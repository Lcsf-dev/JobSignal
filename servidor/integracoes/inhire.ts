// O cabeçalho X-Tenant seleciona a empresa. O endereço de candidatura precisa do identificador e do título.
import type { VagaColetada } from '../classificacao/classificador.ts';
import { consultarDetalhes, tituloDeTi } from '../classificacao/classificador.ts';
import {
  obterJson,
  registro,
  texto,
  guardar,
  modalidadeInformada,
  complementarVaga,
} from './comum.ts';
const novosQuadros = new Map([
  ['olist', 'Olist'],
  ['nuvemshop-tiendanube', 'Nuvemshop'],
  ['contabilizei', 'Contabilizei'],
]);
const empresasInhire = ['mjv', 'dataside', 'brq', 'radix', ...novosQuadros.keys()];
// O endereço público combina o identificador da empresa, o código da vaga e um trecho do título.
export function montarLinkInhire(id: string, titulo: string, identificador = 'mjv'): string {
  const trecho = titulo
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9 ]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .toLowerCase();
  // Validamos os dados que entram no endereço antes de montar o link.
  if (!empresasInhire.includes(identificador) || !/^[a-z0-9-]{1,80}$/i.test(id) || !trecho)
    throw new Error('Identificador ou título InHire inválido para o link.');
  return `https://${identificador}.inhire.app/vagas/${id}/${trecho}`;
}

// O mesmo processo de coleta atende as empresas reconhecidas desta plataforma.
export async function coletarInhire(
  empresa: string,
  identificador = 'mjv',
  tipos?: string[],
): Promise<VagaColetada[]> {
  if (!empresasInhire.includes(identificador)) throw new Error('Empresa InHire não reconhecida.');
  const base = 'https://api.inhire.app/job-posts/public/pages';
  const opcoes = { headers: { 'X-Tenant': identificador } };
  const dados = await obterJson(base, opcoes);
  const nomeQuadro = novosQuadros.get(identificador);
  if (nomeQuadro && dados['tenantName'] !== nomeQuadro)
    throw new Error('A InHire retornou outro quadro.');
  if (!Array.isArray(dados['jobsPage'])) throw new Error('Listagem InHire em formato inesperado.');
  if (dados['jobsPage'].length > 500) throw new Error('A InHire excedeu 500 anúncios.');
  const vagas = new Map<string, VagaColetada>();
  let detalhes = 0;
  // A listagem inclui registros com estados diferentes. Consideramos apenas os publicados.
  const itens = dados['jobsPage'].map(registro);
  if (nomeQuadro)
    itens.sort(
      (a, b) =>
        Number(consultarDetalhes(texto(b['displayName']), tipos)) -
        Number(consultarDetalhes(texto(a['displayName']), tipos)),
    );
  for (const valor of itens) {
    let item = registro(valor);
    if (item['status'] !== 'published') continue;
    const id = texto(item['jobId']);
    if (!/^[a-z0-9-]{1,80}$/i.test(id)) throw new Error('Identificador InHire inválido.');
    // Consultamos detalhes quando o nível identificado no título faz parte das preferências.
    if (
      detalhes < 30 &&
      (consultarDetalhes(texto(item['displayName']), tipos) ||
        (nomeQuadro && tituloDeTi(texto(item['displayName']))))
    ) {
      detalhes++;
      item = await obterJson(`${base}/${id}`, opcoes);
      // Conferimos se a resposta detalhada pertence à oportunidade que foi solicitada.
      if (
        item['jobId'] !== id ||
        item['status'] !== 'published' ||
        (nomeQuadro && item['tenantName'] !== nomeQuadro)
      )
        throw new Error('A vaga InHire mudou durante a consulta.');
    }
    const modalidade = modalidadeInformada(item['workplaceType']);
    const publicada = texto(item['publishedAt']);
    const vaga = {
      idExterno: id,
      titulo: texto(item['displayName']),
      empresa,
      url: montarLinkInhire(id, texto(item['displayName']), identificador),
      localidade: [modalidade, texto(item['location']), texto(item['locationComplement'])]
        .filter(Boolean)
        .join(' · '),
      descricao: texto(item['description']).slice(0, nomeQuadro ? 12000 : 3000),
      ...(Number.isFinite(Date.parse(publicada))
        ? { publicadaEm: new Date(publicada).toISOString() }
        : {}),
    };
    const contrato = item['contractType'];
    guardar(
      vagas,
      nomeQuadro
        ? complementarVaga(vaga, {
            contratacao: Array.isArray(contrato)
              ? contrato.map(texto).filter(Boolean).join(' / ')
              : texto(contrato),
            requisitos: texto(item['requirements']),
            inscricoesAte: texto(item['applicationDeadline']),
          })
        : vaga,
    );
  }
  return [...vagas.values()];
}
