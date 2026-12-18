import type { Ambiente, Fonte } from '../ambiente.ts';
import { configuracaoAtual } from '../banco-de-dados/configuracao.ts';
import { gravarVagas } from '../banco-de-dados/vagas.ts';
import { identificarOrigem } from '../coleta/origem.ts';
import { coletarVagas } from '../coleta/fontes.ts';
import { reservarChamadaBrowserRun } from './limite-navegador.ts';
import { concluirTarefa } from './execucoes.ts';
// Reservar antes de consultar evita que duas entregas da mesma mensagem processem a fonte juntas.
export async function processarTarefa(ambiente: Ambiente, tarefaId: number): Promise<void> {
  const tarefa = await ambiente.DB.prepare(
    `SELECT t.id, t.execucao_id, t.estado, t.tentativas, f.id AS fonte_id, f.nome, f.url, f.plataforma, f.identificador, f.ativa, f.ultima_consulta
    FROM tarefas t JOIN fontes f ON f.id = t.fonte_id WHERE t.id = ?`,
  )
    .bind(tarefaId)
    .first<Fonte & { execucao_id: number; estado: string; tentativas: number; fonte_id: number }>();
  if (
    !tarefa ||
    ['concluida', 'ignorada', 'erro_final'].includes(tarefa.estado) ||
    tarefa.tentativas >= 3
  )
    return;
  const reservado = await ambiente.DB.prepare(
    `UPDATE tarefas SET estado = 'em_execucao', tentativas = tentativas + 1, iniciada_em = CURRENT_TIMESTAMP
    WHERE id = ? AND estado IN ('pendente','enfileirada','erro') AND tentativas < 3`,
  )
    .bind(tarefaId)
    .run();
  if (!reservado.meta.changes) return;
  if (!tarefa.ativa || tarefa.plataforma === 'pendente') {
    await concluirTarefa(
      ambiente,
      tarefaId,
      tarefa.execucao_id,
      'ignorada',
      'Fonte pausada ou sem integração.',
      0,
      0,
    );
    return;
  }
  let lidas = 0;
  let novas = 0;
  try {
    const origem = identificarOrigem(tarefa.url);
    const configuracao = await configuracaoAtual(ambiente.DB);
    const vagas = await coletarVagas(
      origem,
      tarefa.nome,
      ambiente.BROWSER,
      () => reservarChamadaBrowserRun(ambiente.DB),
      JSON.parse(configuracao.tipos),
    );

    const completa =
      ['inhire', 'compleo', 'capgemini', 'ibm', 'nttdata', 'lever', 'ciandt'].includes(
        origem.plataforma,
      ) ||
      (origem.plataforma === 'gupy' && origem.identificador === 'inmetrics');
    ({ lidas, novas } = await gravarVagas(
      ambiente.DB,
      tarefa.fonte_id,
      vagas,
      configuracao,
      completa,
    ));
    await ambiente.DB.prepare(
      `UPDATE fontes SET estado = 'ativa', ultima_tentativa = CURRENT_TIMESTAMP, ultima_consulta = CURRENT_TIMESTAMP,
      ultimo_erro = NULL, total_vagas = ? WHERE id = ? AND ativa=1`,
    )
      .bind(lidas, tarefa.fonte_id)
      .run();
    await concluirTarefa(ambiente, tarefaId, tarefa.execucao_id, 'concluida', null, lidas, novas);
  } catch (erro) {
    const mensagem = erro instanceof Error ? erro.message.slice(0, 250) : 'Erro desconhecido.';
    await ambiente.DB.prepare(
      `UPDATE fontes SET estado = 'erro', ultima_tentativa = CURRENT_TIMESTAMP, ultimo_erro = ? WHERE id = ? AND ativa=1`,
    )
      .bind(mensagem, tarefa.fonte_id)
      .run();
    const erroBrowserRun = /Browser Run/i.test(mensagem);
    const cotaDiariaEsgotada =
      erroBrowserRun && /Browser time limit exceeded for today/i.test(mensagem);
    const limiteDeChamadas = erroBrowserRun && /HTTP\s*429|rate limit exceeded/i.test(mensagem);
    const maximoTentativas = cotaDiariaEsgotada ? 1 : limiteDeChamadas ? 2 : 3;
    const repetir = tarefa.tentativas + 1 < maximoTentativas;
    await concluirTarefa(
      ambiente,
      tarefaId,
      tarefa.execucao_id,
      repetir ? 'erro' : 'erro_final',
      mensagem,
      lidas,
      novas,
    );
    if (repetir) throw new Error(mensagem);
  }
}
