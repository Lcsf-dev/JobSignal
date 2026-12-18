// A consulta usa o filtro de país e verifica cada resposta para evitar aceitar uma página incompleta.
import type { VagaColetada } from '../classificacao/classificador.ts';
import {
  limitePaginas,
  obterJson,
  registro,
  texto,
  guardar,
  linkOficial,
  modalidadeInformada,
} from './comum.ts';
// A consulta à IBM usa resultados paginados com campos específicos do portal.
export async function coletarIbm(empresa: string): Promise<VagaColetada[]> {
  const vagas = new Map<string, VagaColetada>();
  for (let pagina = 0; pagina <= limitePaginas; pagina++) {
    // Os parâmetros da pesquisa selecionam a parcela de resultados desta página.
    const dados = await obterJson('https://www-api.ibm.com/search/api/v2', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        appId: 'careers',
        scopes: ['careers2'],
        query: { bool: { must: [] } },
        post_filter: { bool: { must: [{ term: { field_keyword_05: 'Brazil' } }] } },
        size: 20,
        from: pagina * 20,
        sort: [{ _score: 'desc' }, { pageviews: 'desc' }],
        lang: 'zz',
        localeSelector: {},
        sm: { query: '', lang: 'zz' },
        _source: [
          'title',
          'url',
          'description',
          'field_keyword_05',
          'field_keyword_17',
          'field_keyword_19',
        ],
      }),
    });
    // Uma busca interrompida pode devolver apenas parte das vagas. Conferimos o estado da resposta.
    const itens = registro(dados['hits'])['hits'];
    if (dados['timed_out'] === true || Number(registro(dados['_shards'])['failed']) > 0)
      throw new Error('A IBM retornou uma busca incompleta.');
    if (!Array.isArray(itens)) throw new Error('Listagem IBM em formato inesperado.');
    if (pagina === limitePaginas && itens.length) throw new Error('A IBM excedeu 500 anúncios.');
    for (const valor of itens) {
      // O conteúdo de cada resultado está no campo _source. Confirmamos o país antes de prosseguir.
      const item = registro(registro(valor)['_source']);
      if (item['field_keyword_05'] !== 'Brazil')
        throw new Error('A IBM retornou vaga fora do Brasil.');
      // Extraímos do anúncio o endereço e o número que identificam a vaga.
      const url = linkOficial(item['url'], ['careers.ibm.com']);
      const id = new URL(url).searchParams.get('jobId');
      if (!id || !/^\d+$/.test(id)) throw new Error('Identificador IBM não encontrado no link.');
      guardar(vagas, {
        idExterno: id,
        titulo: texto(item['title']),
        empresa,
        url,
        localidade: [
          modalidadeInformada(item['field_keyword_17']),
          texto(item['field_keyword_19']),
          'Brasil',
        ]
          .filter(Boolean)
          .join(' · '),
        descricao: texto(item['description']).slice(0, 3000),
      });
    }
    // Uma página menor que o limite indica o fim dos resultados.
    if (itens.length < 20) return [...vagas.values()];
  }
  throw new Error('A IBM excedeu o limite de paginação.');
}
