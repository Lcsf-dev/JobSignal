import { type Ambiente } from '../ambiente.ts';
import { resposta, corpoJson } from './respostas.ts';

// Visualização, acompanhamento e arquivamento são ações independentes do envio de e-mail.
export async function atualizarVaga(
  ambiente: Ambiente,
  requisicao: Request,
  id: number,
): Promise<Response> {
  const dados = await corpoJson(requisicao);
  // Abrir o anúncio registra a primeira leitura sem alterar o interesse da pessoa.
  if (dados['visualizada'] === true) {
    await ambiente.DB.prepare(
      'UPDATE vagas SET visualizada_em=COALESCE(visualizada_em,CURRENT_TIMESTAMP) WHERE id=?',
    )
      .bind(id)
      .run();
    return resposta({ ok: true });
  }
  const acompanhamento = dados['acompanhamento'];
  const arquivar = dados['arquivar'];
  if (
    typeof acompanhamento !== 'string' ||
    !['novo', 'interesse', 'candidatura', 'descartado'].includes(String(acompanhamento))
  )
    return resposta({ erro: 'Estado inválido.' }, 400);
  // O servidor move a vaga para o histórico quando a pessoa registra uma candidatura ou um descarte.
  const deveArquivar = acompanhamento === 'candidatura' || acompanhamento === 'descartado';
  if (arquivar !== undefined && arquivar !== deveArquivar)
    return resposta({ erro: 'O histórico deve corresponder ao acompanhamento escolhido.' }, 400);
  // Gravamos a ação junto com a data de arquivamento. Ao restaurar a vaga, limpamos essa data.
  const alteracao = await ambiente.DB.prepare(
    `UPDATE vagas
     SET acompanhamento = ?,
         visualizada_em = COALESCE(visualizada_em, CURRENT_TIMESTAMP),
         arquivada_em = CASE WHEN ? = 1 THEN CURRENT_TIMESTAMP ELSE NULL END
     WHERE id = ? AND (? = 0 OR classificacao = 'elegivel')`,
  )
    .bind(acompanhamento, deveArquivar ? 1 : 0, id, deveArquivar ? 1 : 0)
    .run();
  // Nenhuma linha alterada pode indicar que a situação da vaga mudou desde a última consulta.
  if (!alteracao.meta.changes)
    return resposta({ erro: 'Vaga não encontrada ou não está mais elegível.' }, 404);
  return resposta({ ok: true });
}
