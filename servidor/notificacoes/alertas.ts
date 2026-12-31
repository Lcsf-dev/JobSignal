import type { Ambiente } from '../ambiente.ts';
import { configuracaoAtual } from '../banco-de-dados/configuracao.ts';
import { credenciaisGmail } from '../seguranca/credenciais-de-envio.ts';
import { enviarPeloGmail, gmailConfigurado, type VagaParaEmail } from './envio-de-mensagens.ts';
// Primeiro reservamos as vagas. Após o início da entrega, uma falha ambígua
// exige conferência manual para que o destinatário não receba o mesmo aviso duas vezes.
// A execução é a unidade de envio. Várias vagas podem entrar em uma única mensagem.
export async function notificarExecucao(ambiente: Ambiente, execucaoId: number): Promise<void> {
  const configuracao = await configuracaoAtual(ambiente.DB);
  // Registramos o motivo da ausência de envio para que ele apareça no histórico.
  if (!configuracao.email_ativo) {
    await ambiente.DB.prepare(
      "UPDATE execucoes SET email_estado = 'desativado' WHERE id = ? AND email_estado NOT IN ('enviado','envio_incerto')",
    )
      .bind(execucaoId)
      .run();
    return;
  }
  // Verificamos as credenciais antes de reservar os anúncios para o resumo.
  const segredos = await credenciaisGmail(ambiente);
  if (!gmailConfigurado(segredos)) {
    await ambiente.DB.prepare(
      "UPDATE execucoes SET email_estado = 'configuracao_pendente', email_erro = 'Conecte a conta do Gmail para enviar alertas.' WHERE id = ? AND email_estado NOT IN ('enviado','sem_vagas','envio_incerto')",
    )
      .bind(execucaoId)
      .run();
    return;
  }
  // A atualização condicional deixa apenas um processo assumir o envio desta execução.
  const reserva = await ambiente.DB.prepare(
    `UPDATE execucoes SET email_estado = 'enviando', email_tentativas = email_tentativas + 1,
    email_tentado_em = CURRENT_TIMESTAMP, email_erro = NULL WHERE id = ? AND estado = 'concluida' AND
    (email_estado IN ('pendente','configuracao_pendente','desativado') OR
      (email_estado = 'erro' AND email_tentativas < 3 AND email_tentado_em < datetime('now', '-5 minutes')) OR
      (email_estado = 'enviando' AND email_tentado_em < datetime('now', '-15 minutes')))`,
  )
    .bind(execucaoId)
    .run();
  if (!reserva.meta.changes) return;
  try {
    // Associamos os anúncios disponíveis à execução para evitar que outra busca os envie ao mesmo tempo.
    await ambiente.DB.prepare(
      `UPDATE vagas SET email_execucao_id = ?
      WHERE classificacao = 'elegivel' AND encerrada_em IS NULL AND arquivada_em IS NULL AND notificada_em IS NULL AND email_execucao_id IS NULL
      AND (inscricoes_ate IS NULL OR datetime(inscricoes_ate) > CURRENT_TIMESTAMP)
 AND NOT EXISTS (SELECT 1 FROM vagas anterior WHERE anterior.url=vagas.url AND
 (anterior.notificada_em IS NOT NULL OR anterior.email_execucao_id IS NOT NULL OR anterior.arquivada_em IS NOT NULL))
 AND id=(SELECT MIN(outra.id) FROM vagas outra WHERE outra.url=vagas.url AND outra.classificacao='elegivel' AND outra.encerrada_em IS NULL)`,
    )
      .bind(execucaoId)
      .run();
    // A leitura usa a reserva feita acima para montar a lista de links do e-mail.
    const vagas = await ambiente.DB.prepare(
      `SELECT id, titulo, empresa, url, tipo FROM vagas
      WHERE classificacao = 'elegivel' AND encerrada_em IS NULL AND arquivada_em IS NULL AND notificada_em IS NULL AND email_execucao_id = ?
      AND (inscricoes_ate IS NULL OR datetime(inscricoes_ate) > CURRENT_TIMESTAMP)
      ORDER BY CASE WHEN modalidade='remoto' THEN 0 WHEN modalidade='hibrido' AND instr(estados,'RJ')>0 THEN 1 ELSE 2 END,
        primeira_deteccao, id`,
    )
      .bind(execucaoId)
      .all<VagaParaEmail>();
    // Uma lista vazia encerra a etapa sem disparar uma mensagem sem vagas.
    if (!vagas.results.length) {
      await ambiente.DB.prepare(
        'UPDATE vagas SET email_execucao_id = NULL WHERE email_execucao_id = ? AND notificada_em IS NULL',
      )
        .bind(execucaoId)
        .run();
      await ambiente.DB.prepare(
        "UPDATE execucoes SET email_estado = 'sem_vagas', email_total_vagas = 0 WHERE id = ?",
      )
        .bind(execucaoId)
        .run();
      return;
    }
    // O envio recebe uma função que registra o momento em que a entrega pode começar.
    await enviarPeloGmail(
      segredos,
      { remetente: configuracao.email_remetente, destinatario: configuracao.email_destinatario },
      vagas.results,
      false,
      async () => {
        // Se a conexão cair depois deste registro, não podemos presumir que o destinatário ficou sem o e-mail.
        const registro = await ambiente.DB.prepare(
          "UPDATE execucoes SET email_estado = 'envio_incerto' WHERE id = ? AND email_estado = 'enviando'",
        )
          .bind(execucaoId)
          .run();
        if (!registro.meta.changes)
          throw new Error(
            'Não foi possível registrar a tentativa de envio antes de contactar o Gmail.',
          );
      },
    );

    // O D1 permite até 100 parâmetros por comando. Só confirmamos os IDs enviados.
    // Dividimos os identificadores em lotes para confirmar os anúncios sem exceder o limite de parâmetros.
    const lotes = [];
    for (let inicio = 0; inicio < vagas.results.length; inicio += 90) {
      const ids = vagas.results.slice(inicio, inicio + 90).map((vaga) => vaga.id);
      lotes.push(
        ambiente.DB.prepare(
          `UPDATE vagas SET notificada_em=CURRENT_TIMESTAMP
 WHERE id IN (${ids.map(() => '?').join(',')}) AND email_execucao_id=? AND notificada_em IS NULL`,
        ).bind(...ids, execucaoId),
      );
    }
    const confirmadas = (await ambiente.DB.batch(lotes)).reduce(
      (total, item) => total + item.meta.changes,
      0,
    );
    // A quantidade confirmada deve corresponder ao número de vagas enviadas.
    if (confirmadas !== vagas.results.length)
      throw new Error(
        'O Gmail aceitou a mensagem, mas o registro das vagas precisa ser conferido.',
      );
    // Só depois dessa conferência registramos a conclusão do envio.
    await ambiente.DB.prepare(
      "UPDATE execucoes SET email_estado = 'enviado', email_enviado_em = CURRENT_TIMESTAMP, email_total_vagas = ? WHERE id = ?",
    )
      .bind(vagas.results.length, execucaoId)
      .run();
  } catch (erro) {
    const mensagem =
      erro instanceof Error ? erro.message.slice(0, 250) : 'Falha desconhecida no envio.';
    // Em caso de erro, a limpeza da reserva considera o estado atingido pelo envio.
    await ambiente.DB.prepare(
      `UPDATE vagas SET email_execucao_id = NULL WHERE email_execucao_id = ? AND notificada_em IS NULL
      AND EXISTS (SELECT 1 FROM execucoes WHERE id = ? AND email_estado != 'envio_incerto')`,
    )
      .bind(execucaoId, execucaoId)
      .run();
    await ambiente.DB.prepare(
      "UPDATE execucoes SET email_estado = CASE WHEN email_estado = 'envio_incerto' THEN 'envio_incerto' ELSE 'erro' END, email_erro = ? WHERE id = ?",
    )
      .bind(mensagem, execucaoId)
      .run();
    console.error('Falha ao enviar alerta do JobSignal', execucaoId, mensagem);
  }
}

// A agenda volta a verificar execuções concluídas que ainda precisam de tratamento.
export async function notificarPendentes(ambiente: Ambiente): Promise<void> {
  if (!(await configuracaoAtual(ambiente.DB)).email_ativo) return;
  const execucoes = await ambiente.DB.prepare(
    `SELECT id FROM execucoes WHERE estado = 'concluida'
    AND email_estado IN ('pendente','erro','enviando','configuracao_pendente','desativado') AND
    (email_estado IN ('pendente','configuracao_pendente','desativado') OR
      (email_estado = 'erro' AND email_tentativas < 3 AND email_tentado_em < datetime('now', '-5 minutes')) OR
      (email_estado = 'enviando' AND email_tentado_em < datetime('now', '-15 minutes')))
    ORDER BY id DESC LIMIT 5`,
  ).all<{ id: number }>();
  for (const execucao of execucoes.results) await notificarExecucao(ambiente, execucao.id);
}
