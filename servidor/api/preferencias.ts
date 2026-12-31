import { perfilValido, perfilInicial } from '../classificacao/perfil.ts';
import { tiposPermitidos, type Ambiente } from '../ambiente.ts';
import type { TipoVaga } from '../classificacao/classificador.ts';
import { configuracaoAtual } from '../banco-de-dados/configuracao.ts';
import { avisarAgenda } from '../agendamento/controle.ts';
import {
  emailValido,
  enviarPeloGmail,
  gmailConfigurado,
} from '../notificacoes/envio-de-mensagens.ts';
import { credenciaisGmail, salvarSenhaDeApp } from '../seguranca/credenciais-de-envio.ts';
import { resposta, corpoJson, horaValida } from './respostas.ts';

// Valida os horários e o perfil de vagas antes de atualizar o banco.
export async function salvarPreferencias(
  ambiente: Ambiente,
  requisicao: Request,
): Promise<Response> {
  // O corpo chega como dados externos. Validamos o perfil, os níveis e os horários antes de gravar.
  const dados = await corpoJson(requisicao);
  const tipos = dados['tipos'];
  // Uma aba antiga pode salvar preferências sem enviar a seleção dos horários.
  const anterior =
    dados['manha_ativa'] === undefined || dados['noite_ativa'] === undefined
      ? await configuracaoAtual(ambiente.DB)
      : null;
  const manha = dados['manha_ativa'] === undefined ? !!anterior?.manha_ativa : dados['manha_ativa'];
  const noite = dados['noite_ativa'] === undefined ? !!anterior?.noite_ativa : dados['noite_ativa'];
  // Clientes antigos podem omitir o perfil. Nesse caso usamos as preferências iniciais.
  const perfil = dados['perfil'] ?? perfilInicial;
  if (!perfilValido(perfil))
    return resposta({ erro: 'Confira as modalidades e os estados escolhidos.' }, 400);
  if (
    !horaValida(dados['horario_manha']) ||
    !horaValida(dados['horario_noite']) ||
    typeof manha !== 'boolean' ||
    typeof noite !== 'boolean' ||
    (manha && noite && dados['horario_manha'] === dados['horario_noite']) ||
    !Array.isArray(tipos) ||
    !tipos.length ||
    tipos.some((tipo) => !tiposPermitidos.includes(tipo as TipoVaga)) ||
    typeof dados['pausado'] !== 'boolean' ||
    typeof dados['incluir_pcd'] !== 'boolean' ||
    typeof dados['incluir_mulheres'] !== 'boolean' ||
    typeof dados['email_remetente'] !== 'string' ||
    !emailValido(dados['email_remetente']) ||
    typeof dados['email_destinatario'] !== 'string' ||
    !emailValido(dados['email_destinatario']) ||
    typeof dados['email_ativo'] !== 'boolean'
  ) {
    return resposta(
      { erro: 'Informe horários, tipos de vaga e endereços de e-mail válidos.' },
      400,
    );
  }
  // Os parâmetros seguem a ordem das colunas para salvar as preferências na mesma operação.
  await ambiente.DB.prepare(
    `UPDATE configuracao
     SET perfil = ?, horario_manha = ?, horario_noite = ?, manha_ativa = ?, noite_ativa = ?, tipos = ?, pausado = ?,
         incluir_pcd = ?, incluir_mulheres = ?, email_remetente = ?, email_destinatario = ?,
         email_ativo = ?, atualizado_em = CURRENT_TIMESTAMP
     WHERE id = 1`,
  )
    .bind(
      JSON.stringify(perfil),
      dados['horario_manha'],
      dados['horario_noite'],
      Number(manha),
      Number(noite),
      JSON.stringify([...new Set(tipos)]),
      dados['pausado'] ? 1 : 0,
      dados['incluir_pcd'] ? 1 : 0,
      dados['incluir_mulheres'] ? 1 : 0,
      dados['email_remetente'].trim(),
      dados['email_destinatario'].trim(),
      dados['email_ativo'] ? 1 : 0,
    )
    .run();
  await avisarAgenda(ambiente, 'preferencias');
  return resposta({ ok: true });
}

// A senha é gravada separadamente do perfil e nunca é devolvida ao navegador.
export async function gravarCredencial(ambiente: Ambiente, requisicao: Request): Promise<Response> {
  // A senha segue uma rota separada para ficar fora da resposta comum de configurações.
  const dados = await corpoJson(requisicao);
  if (typeof dados['senha'] !== 'string')
    return resposta({ erro: 'Informe a senha de app do Gmail.' }, 400);
  try {
    await salvarSenhaDeApp(ambiente, dados['senha']);
    await avisarAgenda(ambiente, 'preferencias');
  } catch (erro) {
    return resposta(
      { erro: erro instanceof Error ? erro.message : 'Não foi possível salvar a senha de app.' },
      400,
    );
  }
  return resposta({ ok: true });
}

// O teste usa os endereços já salvos no servidor.
export async function testarEnvio(ambiente: Ambiente): Promise<Response> {
  // A mensagem de teste usa as preferências já gravadas e as credenciais disponíveis no servidor.
  const configuracao = await configuracaoAtual(ambiente.DB);
  const segredos = await credenciaisGmail(ambiente);
  if (!gmailConfigurado(segredos))
    return resposta({ erro: 'A conta do Gmail ainda não foi conectada.' }, 409);
  try {
    await enviarPeloGmail(
      segredos,
      { remetente: configuracao.email_remetente, destinatario: configuracao.email_destinatario },
      [],
      true,
    );
    return resposta({
      ok: true,
      mensagem: `E-mail de teste enviado para ${configuracao.email_destinatario}.`,
    });
  } catch (erro) {
    return resposta(
      { erro: erro instanceof Error ? erro.message : 'Falha no envio do teste.' },
      502,
    );
  }
}
