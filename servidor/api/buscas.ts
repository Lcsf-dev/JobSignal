import { type Ambiente } from '../ambiente.ts';
import { criarExecucao, revisarExecucoes } from '../filas/execucoes.ts';
import { resposta } from './respostas.ts';

// Exibe o resultado individual de cada fonte da busca selecionada.
export async function consultarTarefas(ambiente: Ambiente, id: number): Promise<Response> {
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
  await revisarExecucoes(ambiente);
  const fonteId = parametros.has('fonte') ? Number(parametros.get('fonte')) : null;
  if (fonteId !== null && (!Number.isSafeInteger(fonteId) || fonteId < 1))
    return resposta({ erro: 'Fonte inválida.' }, 400);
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
  const ativa = await ambiente.DB.prepare(
    "SELECT id FROM execucoes WHERE estado IN ('pendente','em_andamento') AND total_fontes > 0 LIMIT 1",
  ).first();
  if (ativa)
    return resposta(
      { erro: 'Uma busca já está em andamento. Acompanhe o histórico antes de iniciar outra.' },
      409,
    );
  const execucao = await criarExecucao(
    ambiente,
    `manual:${Date.now()}`,
    new Date().toISOString(),
    fonteId,
  );
  return resposta({ ok: true, execucaoId: execucao.id, totalFontes: execucao.total }, 202);
}
