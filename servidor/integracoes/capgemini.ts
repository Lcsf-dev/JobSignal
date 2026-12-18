// O total informado pelo portal determina quantas páginas precisamos consultar.
import type { VagaColetada } from '../classificacao/classificador.ts';
import { limitePaginas, obterJson, registro, texto, guardar, linkOficial } from './comum.ts';
export async function coletarCapgemini(empresa: string): Promise<VagaColetada[]> {
  const vagas = new Map<string, VagaColetada>();
  for (let pagina = 1; pagina <= limitePaginas; pagina++) {
    const dados = await obterJson(
      `https://cg-jobstream-api.azurewebsites.net/api/job-search?country_code=br-pt&size=20&page=${pagina}`,
    );
    const total = dados['count'];
    if (!Array.isArray(dados['data']) || !Number.isSafeInteger(total) || Number(total) < 0)
      throw new Error('Listagem Capgemini em formato inesperado.');
    if (Number(total) > 500) throw new Error('A Capgemini excedeu 500 anúncios.');
    const itens = dados['data'];
    if (!itens.length && vagas.size < Number(total))
      throw new Error('A Capgemini retornou página vazia antes do fim.');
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
    if (vagas.size >= Number(total)) return [...vagas.values()];
  }
  throw new Error('A Capgemini excedeu o limite de paginação.');
}
