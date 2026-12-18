import { type Ambiente } from '../ambiente.ts';
import { resposta, respostaLimite, compararToken, dentroDoLimite } from './respostas.ts';
import { listar } from './listas.ts';
import { consultarPainel } from './painel.ts';
import { salvarPreferencias, gravarCredencial, testarEnvio } from './preferencias.ts';
import { verificarIntegracao, cadastrarFonte, editarFonte, removerFonte } from './fontes.ts';
import { atualizarVaga } from './vagas.ts';
import { consultarTarefas, iniciarBusca } from './buscas.ts';

// Toda rota privada passa pelas verificações abaixo antes de consultar o banco.
export async function api(requisicao: Request, ambiente: Ambiente): Promise<Response> {
  if (!ambiente.ACESSO_TOKEN || ambiente.ACESSO_TOKEN.length < 24)
    return resposta({ erro: 'Configure o segredo ACESSO_TOKEN antes de usar a API.' }, 503);
  const token = requisicao.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? '';
  const origem = requisicao.headers.get('cf-connecting-ip') ?? 'origem-desconhecida';
  if (!compararToken(token, ambiente.ACESSO_TOKEN)) {
    if (!(await dentroDoLimite(ambiente.LIMITE_TENTATIVAS, origem))) return respostaLimite();
    return resposta({ erro: 'Acesso não autorizado.' }, 401);
  }
  if (!(await dentroDoLimite(ambiente.LIMITE_API, origem))) return respostaLimite();
  const { pathname: caminho, searchParams: parametros } = new URL(requisicao.url);
  const metodo = requisicao.method;
  if (
    metodo === 'POST' &&
    (caminho === '/api/executar' || caminho === '/api/email/testar') &&
    !(await dentroDoLimite(ambiente.LIMITE_ACOES, caminho))
  )
    return respostaLimite();

  // Após validar a sessão, cada caminho leva ao módulo do mesmo assunto.
  if (metodo === 'GET' && ['/api/fontes', '/api/vagas', '/api/execucoes'].includes(caminho))
    return listar(ambiente.DB, caminho, parametros);
  if (metodo === 'POST' && caminho === '/api/identificar') return verificarIntegracao(requisicao);
  if (caminho === '/api/estado' && metodo === 'GET') return consultarPainel(ambiente);
  if (caminho === '/api/configuracao' && metodo === 'PUT')
    return salvarPreferencias(ambiente, requisicao);
  if (caminho === '/api/email/senha-app' && metodo === 'PUT')
    return gravarCredencial(ambiente, requisicao);
  if (caminho === '/api/email/testar' && metodo === 'POST') return testarEnvio(ambiente);
  if (caminho === '/api/fontes' && metodo === 'POST') return cadastrarFonte(ambiente, requisicao);

  const fonteId = /^\/api\/fontes\/(\d+)$/.exec(caminho);
  if (fonteId && metodo === 'PATCH') return editarFonte(ambiente, requisicao, Number(fonteId[1]));
  if (fonteId && metodo === 'DELETE') return removerFonte(ambiente, Number(fonteId[1]));

  const vagaId = /^\/api\/vagas\/(\d+)$/.exec(caminho);
  if (vagaId && metodo === 'PATCH') return atualizarVaga(ambiente, requisicao, Number(vagaId[1]));

  const tarefasExecucao = /^\/api\/execucoes\/(\d+)\/tarefas$/.exec(caminho);
  if (tarefasExecucao && metodo === 'GET')
    return consultarTarefas(ambiente, Number(tarefasExecucao[1]));
  if (caminho === '/api/executar' && metodo === 'POST') return iniciarBusca(ambiente, parametros);
  return resposta({ erro: 'Rota não encontrada.' }, 404);
}
