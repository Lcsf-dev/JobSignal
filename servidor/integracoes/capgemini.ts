// O total informado pelo portal determina quantas páginas precisamos consultar.
import type { VagaColetada } from '../classificacao/classificador.ts';
import { limitePaginas, obterJson, registro, texto, guardar, linkOficial } from './comum.ts';
export async function coletarCapgemini(empresa: string): Promise<VagaColetada[]> {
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
