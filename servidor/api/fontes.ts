import { type Ambiente, type Fonte } from '../ambiente.ts';
import { identificarOrigem } from '../coleta/origem.ts';
import { resposta, corpoJson } from './respostas.ts';

// O link institucional, o quadro e uma URL com parâmetros podem identificar a mesma empresa.
async function quadroCadastrado(
  ambiente: Ambiente,
  origem: ReturnType<typeof identificarOrigem>,
  exceto = 0,
) {
  if (
    !origem.identificador ||
    !['gupy', 'inhire', 'ashby', 'greenhouse', 'jobposting'].includes(origem.plataforma)
  )
    return false;
  return !!(await ambiente.DB.prepare(
    "SELECT 1 FROM fontes WHERE plataforma=? AND identificador=? AND estado<>'excluida' AND id<>? LIMIT 1",
  )
    .bind(origem.plataforma, origem.identificador, exceto)
    .first());
}

// A identificação do endereço não grava dados.
export async function verificarIntegracao(requisicao: Request): Promise<Response> {
  // Esta etapa reconhece o endereço antes que a pessoa confirme o cadastro.
  const dados = await corpoJson(requisicao);
  return resposta(identificarOrigem(String(dados['url'] ?? '')));
}

// O cadastro da mesma URL recupera o registro se ele havia sido removido.
export async function cadastrarFonte(ambiente: Ambiente, requisicao: Request): Promise<Response> {
  // Validamos o nome e a URL recebidos do formulário antes de escrever no banco.
  const dados = await corpoJson(requisicao);
  const nome = String(dados['nome'] ?? '')
    .trim()
    .slice(0, 100);
  if (!nome || typeof dados['url'] !== 'string')
    return resposta({ erro: 'Informe nome e URL da página de vagas.' }, 400);
  const origem = identificarOrigem(dados['url']);
  if (await quadroCadastrado(ambiente, origem))
    return resposta({ erro: 'Este quadro de vagas já está cadastrado.' }, 409);
  // A URL identifica a fonte. Em caso de conflito, só reativamos um cadastro que havia sido excluído.
  const inclusao = await ambiente.DB.prepare(
    `INSERT INTO fontes (nome, url, plataforma, identificador, ativa, estado)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(url) DO UPDATE SET
       nome = excluded.nome,
       plataforma = excluded.plataforma,
       identificador = excluded.identificador,
       ativa = excluded.ativa,
       estado = excluded.estado,
       ultimo_erro = NULL
     WHERE fontes.estado = 'excluida'`,
  )
    // bind associa os valores aos pontos de interrogação na ordem em que aparecem na consulta.
    .bind(
      nome,
      origem.url,
      origem.plataforma,
      origem.identificador,
      origem.plataforma === 'pendente' ? 0 : 1,
      origem.plataforma === 'pendente' ? 'integracao_pendente' : 'ativa',
    )
    .run();
  if (!inclusao.meta.changes) return resposta({ erro: 'Esta URL já está cadastrada.' }, 409);
  return resposta({ ok: true, plataforma: origem.plataforma }, 201);
}

// A edição e a pausa mantêm o identificador para preservar o histórico.
export async function editarFonte(
  ambiente: Ambiente,
  requisicao: Request,
  id: number,
): Promise<Response> {
  // Buscamos o cadastro atual porque uma edição pode alterar somente parte dos campos.
  const dados = await corpoJson(requisicao);
  const atual = await ambiente.DB.prepare('SELECT * FROM fontes WHERE id = ?')
    .bind(id)
    .first<Fonte>();
  if (!atual) return resposta({ erro: 'Fonte não encontrada.' }, 404);
  const nome = typeof dados['nome'] === 'string' ? dados['nome'].trim().slice(0, 100) : atual.nome;
  const origem =
    typeof dados['url'] === 'string'
      ? identificarOrigem(dados['url'])
      : identificarOrigem(atual.url);
  const ativa = typeof dados['ativa'] === 'boolean' ? dados['ativa'] : Boolean(atual.ativa);
  if (!nome) return resposta({ erro: 'Informe o nome do site.' }, 400);
  if (
    typeof dados['url'] === 'string' &&
    dados['url'] !== atual.url &&
    (await quadroCadastrado(ambiente, origem, id))
  )
    return resposta({ erro: 'Este quadro de vagas já está cadastrado.' }, 409);
  if (ativa && origem.plataforma === 'pendente')
    return resposta({ erro: 'Fonte sem integração não pode ser ativada.' }, 400);
  await ambiente.DB.prepare(
    `UPDATE fontes
     SET nome = ?, url = ?, plataforma = ?, identificador = ?, ativa = ?, estado = ?, ultimo_erro = NULL
     WHERE id = ?`,
  )
    .bind(
      nome,
      origem.url,
      origem.plataforma,
      origem.identificador,
      ativa ? 1 : 0,
      origem.plataforma === 'pendente' ? 'integracao_pendente' : ativa ? 'ativa' : 'pausada',
      atual.id,
    )
    .run();
  return resposta({ ok: true });
}

// A exclusão apenas desativa e oculta a fonte.
export async function removerFonte(ambiente: Ambiente, id: number): Promise<Response> {
  // A exclusão desativa o site e guarda o histórico para que seja possível recuperá-lo.
  await ambiente.DB.prepare(`UPDATE fontes SET ativa = 0, estado = 'excluida' WHERE id = ?`)
    .bind(id)
    .run();
  return resposta({ ok: true });
}
