import { consultarDetalhes, type VagaColetada } from '../classificacao/classificador.ts';
import { limitePaginas, obter, obterJson, registro, texto, guardar, linkOficial } from './comum.ts';

export async function coletarCapgemini(empresa: string, tipos?: string[]) {
  try {
    return await coletarApi(empresa);
  } catch (erro) {
    if (!(erro instanceof Error || erro instanceof DOMException)) throw erro;
    const tempoEsgotado =
      erro.name === 'TimeoutError' || erro.message === 'The operation was aborted due to timeout';
    if (!tempoEsgotado && erro.message !== 'Fonte respondeu HTTP 403.') throw erro;
    // A lista do portal pode ter cobertura diferente da API. Não contar ausências.
    return Object.assign(await coletarPortal(empresa, tipos), { parcial: true });
  }
}

const portal = 'https://careers.capgemini.com';

async function coletarPortal(empresa: string, tipos?: string[]) {
  const vagas = new Map<string, VagaColetada>();
  // A versão britânica também publica vagas brasileiras que não aparecem na americana.
  for (const idioma of ['pt_BR', 'en_US', 'en_GB']) {
    const pagina = new URL('/search/?q=&optionsFacetsDD_country=BR', portal);
    pagina.searchParams.set('locale', idioma);
    const anuncios = new Map<string, VagaColetada>();
    let total: number | undefined;
    for (let indice = 0; indice < limitePaginas; indice++) {
      if (indice) pagina.searchParams.set('startrow', String(anuncios.size));
      const html = await obter(pagina.href);
      if (!indice && html.includes('id="noresults"')) {
        total = 0;
        break;
      }
      const faixa = html.match(
        /<table\b[^>]*id="searchresults"[^>]*aria-label="[^"]*?(?:resultados|results) (\d+) (?:a|to) (\d+) (?:de|of) (\d+)"/i,
      );
      const linhas = [...html.matchAll(/<tr class="data-row">([\s\S]*?)<\/tr>/gi)];
      if (
        !faixa ||
        !linhas.length ||
        Number(faixa[1]) !== anuncios.size + 1 ||
        Number(faixa[2]) !== anuncios.size + linhas.length ||
        Number(faixa[2]) > Number(faixa[3]) ||
        (total !== undefined && total !== Number(faixa[3]))
      )
        throw new Error('Paginação incompleta no portal da Capgemini.');
      total = Number(faixa[3]);
      if (total > 500) throw new Error('A Capgemini excedeu 500 anúncios.');
      for (const [, linha] of linhas) {
        const link = linha.match(
          /<a\b[^>]*href="(\/job\/[^\/"?#]+\/(\d+)\/)"[^>]*>([\s\S]*?)<\/a>/i,
        );
        const local = texto(linha.match(/<span class="jobLocation">([^<]*)/i)?.[1]);
        if (!link || !/,\s*BR$/i.test(local))
          throw new Error('Link ou localização inválida no portal da Capgemini.');
        guardar(anuncios, {
          idExterno: 'portal:' + link[2],
          titulo: texto(link[3]),
          empresa,
          url: linkOficial(portal + link[1], ['careers.capgemini.com']),
          localidade: local + ' · Brasil',
          descricao: '',
        });
      }
      if (anuncios.size === total) break;
    }
    if (anuncios.size !== total) throw new Error('A Capgemini excedeu o limite de paginação.');
    for (const [id, vaga] of anuncios) if (!vagas.has(id)) vagas.set(id, vaga);
    if (vagas.size > 500) throw new Error('A Capgemini excedeu 500 anúncios.');
  }
  const lista = [...vagas.values()];
  for (const vaga of lista.filter((item) => consultarDetalhes(item.titulo, tipos)).slice(0, 30)) {
    const html = await obter(vaga.url);
    const trecho = html.split(/<span\b[^>]*itemprop="description"[^>]*>/i)[1];
    if (!trecho) throw new Error('Descrição da vaga da Capgemini não encontrada.');
    vaga.descricao = texto(trecho.split(/<script\b|<footer\b|<div class="apply/i)[0]).slice(
      0,
      3000,
    );
  }
  return lista;
}

// A API e o portal podem usar IDs diferentes para o mesmo link de candidatura.
export function preservarIdsCapgemini(
  vagas: VagaColetada[],
  anteriores: { url: string; id_externo: string }[],
) {
  const numero = (url: string) =>
    url.match(/^https:\/\/careers\.capgemini\.com\/job\/(?:[^/?#]+\/)?(\d+)\/?(?:[?#]|$)/i)?.[1];
  const ids = new Map<string, string>();
  for (const anterior of anteriores) {
    const codigo = numero(anterior.url);
    if (codigo) ids.set(codigo, anterior.id_externo);
  }
  const usados = new Set<string>();
  for (const vaga of vagas) {
    const codigo = numero(vaga.url);
    const anterior = codigo && ids.get(codigo);
    if (anterior && (vaga.idExterno.startsWith('portal:') || anterior.startsWith('portal:')))
      vaga.idExterno = anterior;
    if (usados.has(vaga.idExterno)) throw new Error('Identificador duplicado na Capgemini.');
    usados.add(vaga.idExterno);
  }
}

async function coletarApi(empresa: string): Promise<VagaColetada[]> {
  // Guardamos as oportunidades pelo identificador para conferir o total ao final da consulta.
  const vagas = new Map<string, VagaColetada>();
  for (let pagina = 1; pagina <= limitePaginas; pagina++) {
    const dados = await obterJson(
      `https://cg-jobstream-api.azurewebsites.net/api/job-search?country_code=br-pt&size=20&page=${pagina}`,
    );
    // A resposta informa o total esperado. Conferimos se os itens recebidos formam uma lista válida.
    const total = dados['count'];
    if (!Array.isArray(dados['data']) || !Number.isSafeInteger(total) || Number(total) < 0)
      throw new Error('Listagem Capgemini em formato inesperado.');
    if (Number(total) > 500) throw new Error('A Capgemini excedeu 500 anúncios.');
    const itens = dados['data'];
    if (!itens.length && vagas.size < Number(total))
      throw new Error('A Capgemini retornou página vazia antes do fim.');
    // A validação de cada item acontece antes de converter os dados da empresa para o formato comum.
    for (const valor of itens) {
      const item = registro(valor);
      if (!/^(?:pt-br|br-pt)$/i.test(texto(item['country_code'])))
        throw new Error('A Capgemini retornou vaga fora do filtro brasileiro.');
      guardar(vagas, {
        idExterno: texto(item['id']),
        titulo: texto(item['title']),
        empresa,
        url: linkOficial(item['apply_job_url'], ['careers.capgemini.com', 'www.capgemini.com']),
        localidade: [texto(item['location']), 'Brasil'].filter(Boolean).join(' · '),
        descricao: texto(item['description_stripped'] || item['description']).slice(0, 3000),
      });
    }
    // Quando a contagem alcança o total informado, já podemos encerrar a paginação.
    if (vagas.size >= Number(total)) return [...vagas.values()];
  }
  throw new Error('A Capgemini excedeu o limite de paginação.');
}
