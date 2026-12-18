import type { Ambiente } from '../ambiente.ts';
import { sincronizarFontes } from '../banco-de-dados/configuracao.ts';
import { notificarExecucao } from '../notificacoes/alertas.ts';

// Uma mesma chave agendada pode chegar duas vezes. Somente a primeira cria tarefas.
export async function criarExecucao(
  ambiente: Ambiente,
  chave: string,
  previstaEm: string,
  fonteId: number | null = null,
): Promise<{ id: number; total: number }> {
  if (fonteId === null) await sincronizarFontes(ambiente);
  const criada = await ambiente.DB.prepare(
    'INSERT OR IGNORE INTO execucoes (chave, prevista_em) VALUES (?, ?)',
  )
    .bind(chave, previstaEm)
    .run();
  const execucao = await ambiente.DB.prepare('SELECT id FROM execucoes WHERE chave = ?')
    .bind(chave)
    .first<{ id: number }>();
  if (!execucao) throw new Error('Não foi possível criar a execução.');
  if (!criada.meta.changes) return { id: execucao.id, total: 0 };
  await ambiente.DB.prepare(
    `INSERT OR IGNORE INTO tarefas (execucao_id, fonte_id)
    SELECT ?, id FROM fontes WHERE ativa = 1 AND plataforma != 'pendente' AND (? IS NULL OR id=?)`,
  )
    .bind(execucao.id, fonteId, fonteId)
    .run();
  await ambiente.DB.prepare(
    `UPDATE execucoes SET total_fontes = (SELECT COUNT(*) FROM tarefas WHERE execucao_id = ?) WHERE id = ?`,
  )
    .bind(execucao.id, execucao.id)
    .run();
  const contagem = await ambiente.DB.prepare(
    'SELECT total_fontes AS total FROM execucoes WHERE id = ?',
  )
    .bind(execucao.id)
    .first<{ total: number }>();
  const total = contagem?.total ?? 0;
  if (total === 0) {
    await ambiente.DB.prepare(
      "UPDATE execucoes SET estado = 'sem_fontes', concluida_em = CURRENT_TIMESTAMP, email_estado = 'sem_vagas' WHERE id = ?",
    )
      .bind(execucao.id)
      .run();
    return { id: execucao.id, total };
  }
  await distribuirPendencias(ambiente);
  return { id: execucao.id, total };
}

// O agendador recupera mensagens perdidas, inclusive se a fila já esgotou as tentativas.
export async function distribuirPendencias(ambiente: Ambiente) {
  await ambiente.DB.prepare(
    `UPDATE tarefas SET
 estado=CASE WHEN tentativas>=3 THEN 'erro_final' ELSE 'pendente' END,
 erro=CASE WHEN tentativas>=3 THEN 'Tempo de execução excedido.' ELSE erro END
 WHERE (estado='em_execucao' AND iniciada_em<datetime('now','-15 minutes'))
 OR (estado='enfileirada' AND COALESCE(enfileirada_em,'')<datetime('now','-20 minutes'))
 OR (estado='erro' AND COALESCE(concluida_em,'')<datetime('now','-5 minutes'))`,
  ).run();
  const tarefas = await ambiente.DB.prepare(
    `SELECT id FROM tarefas WHERE estado = 'pendente' ORDER BY id LIMIT 25`,
  ).all<{ id: number }>();
  if (!tarefas.results.length) return;
  try {
    await ambiente.FILA.sendBatch(
      tarefas.results.map((tarefa) => ({ body: { tarefaId: tarefa.id } })),
    );
    await ambiente.DB.batch(
      tarefas.results.map((tarefa) =>
        ambiente.DB.prepare(
          `UPDATE tarefas SET estado = 'enfileirada', enfileirada_em=CURRENT_TIMESTAMP WHERE id = ? AND estado = 'pendente'`,
        ).bind(tarefa.id),
      ),
    );
  } catch (erro) {
    console.error('Falha ao enfileirar tarefas', erro);
  }
}

// Em um erro temporário a fila ainda tentará novamente. Um erro final conta como
// tarefa processada, inclusive quando a cota terminou logo na primeira tentativa.
export async function revisarExecucoes(ambiente: Ambiente, id: number | null = null) {
  const finalizadas = "('concluida','ignorada','erro_final')";
  const completa = `NOT EXISTS (SELECT 1 FROM tarefas WHERE execucao_id=execucoes.id AND estado NOT IN ${finalizadas})`;
  await ambiente.DB.prepare(
    `UPDATE execucoes SET
 concluida_fontes=(SELECT count(*) FROM tarefas WHERE execucao_id=execucoes.id AND estado IN ${finalizadas}),
 erros=(SELECT count(*) FROM tarefas WHERE execucao_id=execucoes.id AND estado IN ('erro','erro_final')),
 estado=CASE WHEN ${completa} THEN 'concluida' ELSE 'em_andamento' END,
 concluida_em=CASE WHEN ${completa} THEN CURRENT_TIMESTAMP ELSE NULL END
 WHERE estado IN ('pendente','em_andamento') AND total_fontes>0 AND (? IS NULL OR id=?)`,
  )
    .bind(id, id)
    .run();
}
export async function concluirTarefa(
  ambiente: Ambiente,
  tarefaId: number,
  execucaoId: number,
  estado: string,
  erro: string | null,
  lidas: number,
  novas: number,
) {
  await ambiente.DB.prepare(
    `UPDATE tarefas SET estado=?,erro=?,vagas_lidas=?,vagas_novas=?,concluida_em=CURRENT_TIMESTAMP WHERE id=?`,
  )
    .bind(estado, erro, lidas, novas, tarefaId)
    .run();
  await revisarExecucoes(ambiente, execucaoId);
  const execucao = await ambiente.DB.prepare('SELECT estado FROM execucoes WHERE id=?')
    .bind(execucaoId)
    .first<{ estado: string }>();
  if (execucao?.estado === 'concluida') {
    try {
      await notificarExecucao(ambiente, execucaoId);
    } catch (erro) {
      console.error('Falha ao preparar aviso', execucaoId, erro);
    }
  }
}
