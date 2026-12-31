import { type Ambiente } from '../ambiente.ts';
import { criarExecucao, revisarExecucoes } from '../filas/execucoes.ts';
import { resposta } from './respostas.ts';
import { avisarAgenda } from '../agendamento/controle.ts';
import { encerrarVencidas } from '../agendamento/agenda.ts';

// Exibe o resultado individual de cada fonte da busca selecionada.
export async function consultarTarefas(ambiente: Ambiente, id: number): Promise<Response> {
  // A consulta combina cada tarefa com o nome do site e limita a resposta à execução solicitada.
  return resposta(
    (
      await ambiente.DB.prepare(
        `SELECT t.id, f.nome AS fonte, t.estado, t.tentativas, t.vagas_lidas, t.vagas_novas, t.erro
         FROM tarefas t
         JOIN fontes f ON f.id = t.fonte_id
         WHERE t.execucao_id = ?
         ORDER BY f.nome`,
      )
        .bind(id)
        .all()
    ).results,
  );
}

// As buscas manuais podem consultar uma única fonte ou todas as ativas.
export async function iniciarBusca(
  ambiente: Ambiente,
  parametros: URLSearchParams,
): Promise<Response> {
  // Atualizamos as buscas anteriores antes de decidir se outra pode começar.
  await revisarExecucoes(ambiente);
  const fonteId = parametros.has('fonte') ? Number(parametros.get('fonte')) : null;
  if (fonteId !== null && (!Number.isSafeInteger(fonteId) || fonteId < 1))
    return resposta({ erro: 'Fonte inválida.' }, 400);
  // A contagem só considera fontes ativas para as quais já existe uma integração.
  const fontes = await ambiente.DB.prepare(
    "SELECT COUNT(*) AS total FROM fontes WHERE ativa = 1 AND plataforma != 'pendente' AND (? IS NULL OR id=?)",
  )
    .bind(fonteId, fonteId)
    .first<{ total: number }>();
  if (!fontes?.total)
    return resposta(
      { erro: 'Nenhum site com integração ativa. Confira a situação em Sites monitorados.' },
      409,
    );
  // Uma execução ainda em andamento impede que dois cliques iniciem buscas sobrepostas.
  const ativa = await ambiente.DB.prepare(
    "SELECT id FROM execucoes WHERE estado IN ('pendente','em_andamento') AND total_fontes > 0 LIMIT 1",
  ).first();
  if (ativa)
    return resposta(
      { erro: 'Uma busca já está em andamento. Acompanhe o histórico antes de iniciar outra.' },
      409,
    );
  // A criação registra o trabalho. A fila permite responder ao painel sem esperar pelos sites.
  await encerrarVencidas(ambiente);
  await avisarAgenda(ambiente, 'acompanhar');
  const execucao = await criarExecucao(
    ambiente,
    `manual:${Date.now()}`,
    new Date().toISOString(),
    fonteId,
  );
  return resposta({ ok: true, execucaoId: execucao.id, totalFontes: execucao.total }, 202);
}
