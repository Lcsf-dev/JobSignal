// O cabeçalho X-Tenant seleciona a empresa. O endereço de candidatura precisa do identificador e do título.
import type { VagaColetada } from '../classificacao/classificador.ts';
import { consultarDetalhes } from '../classificacao/classificador.ts';
import { obterJson, registro, texto, guardar, modalidadeInformada } from './comum.ts';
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
  if (!['mjv', 'dataside'].includes(identificador) || !/^[a-z0-9-]{1,80}$/i.test(id) || !trecho)
    throw new Error('Identificador ou título InHire inválido para o link.');
  return `https://${identificador}.inhire.app/vagas/${id}/${trecho}`;
}

// O mesmo processo de coleta atende as empresas reconhecidas desta plataforma.
export async function coletarInhire(
  empresa: string,
  identificador = 'mjv',
  tipos?: string[],
): Promise<VagaColetada[]> {
  if (!['mjv', 'dataside'].includes(identificador))
    throw new Error('Empresa InHire não reconhecida.');
  const base = 'https://api.inhire.app/job-posts/public/pages';
  const opcoes = { headers: { 'X-Tenant': identificador } };
  const dados = await obterJson(base, opcoes);
  if (!Array.isArray(dados['jobsPage'])) throw new Error('Listagem InHire em formato inesperado.');
  if (dados['jobsPage'].length > 500) throw new Error('A InHire excedeu 500 anúncios.');
  const vagas = new Map<string, VagaColetada>();
  let detalhes = 0;
  // A listagem inclui registros com estados diferentes. Consideramos apenas os publicados.
  for (const valor of dados['jobsPage']) {
    let item = registro(valor);
    if (item['status'] !== 'published') continue;
    const id = texto(item['jobId']);
    if (!/^[a-z0-9-]{1,80}$/i.test(id)) throw new Error('Identificador InHire inválido.');
    // Consultamos detalhes quando o nível identificado no título faz parte das preferências.
    if (consultarDetalhes(texto(item['displayName']), tipos)) {
      if (++detalhes > 30)
        throw new Error('A InHire excedeu 30 consultas de detalhes; divida a coleta em etapas.');
      item = await obterJson(`${base}/${id}`, opcoes);
      // Conferimos se a resposta detalhada pertence à oportunidade que foi solicitada.
      if (item['jobId'] !== id || item['status'] !== 'published')
        throw new Error('A vaga InHire mudou durante a consulta.');
    }
    const modalidade = modalidadeInformada(item['workplaceType']);
    const publicada = texto(item['publishedAt']);
    guardar(vagas, {
      idExterno: id,
      titulo: texto(item['displayName']),
      empresa,
      url: montarLinkInhire(id, texto(item['displayName']), identificador),
      localidade: [modalidade, texto(item['location']), texto(item['locationComplement'])]
        .filter(Boolean)
        .join(' · '),
      descricao: texto(item['description']).slice(0, 3000),
      ...(Number.isFinite(Date.parse(publicada))
        ? { publicadaEm: new Date(publicada).toISOString() }
        : {}),
    });
  }
  return [...vagas.values()];
}
