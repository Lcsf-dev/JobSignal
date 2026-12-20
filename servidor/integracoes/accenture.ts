import type { VagaColetada } from '../classificacao/classificador.ts';
import { guardar, obterJson, registro, texto, linkOficial, modalidadeInformada } from './comum.ts';

// A página brasileira consulta o índice público da Accenture. O Workday recebe a candidatura.
// O formulário fica sem palavras-chave fixas. O perfil do JobSignal decide a elegibilidade.
export async function coletarAccenture(empresa: string): Promise<VagaColetada[]> {
  const vagas = new Map<string, VagaColetada>();
  const tamanho = 12;
  let total: number | undefined;
  for (let inicio = 0; inicio < 30 * tamanho; inicio += tamanho) {
    const formulario = new FormData();
    const campos = {
      startIndex: inicio,
      maxResultSize: tamanho,
      jobKeyword: '',
      jobCountry: 'Brasil',
      jobLanguage: 'pt-br',
      countrySite: 'br-pt',
      sortBy: 2,
      searchType: 'vectorSearch',
      enableQueryBoost: true,
      minScore: 0.6,
      getFeedbackJudgmentEnabled: true,
      useCleanEmbedding: true,
      score: true,
      totalHits: true,
      debugQuery: false,
      jobFilters: '[]',
    };
    for (const [chave, valor] of Object.entries(campos)) formulario.append(chave, String(valor));
    const dados = await obterJson('https://www.accenture.com/api/accenture/elastic/findjobs', {
      method: 'POST',
      body: formulario,
    });
    const contagem = registro(dados['totalHits']);
    const quantidade = contagem['total'];
    const itens = dados['data'];
    if (
      !Number.isSafeInteger(quantidade) ||
      Number(quantidade) < 0 ||
      String(contagem['overMaxHits']).toLowerCase() === 'true' ||
      (total !== undefined && total !== quantidade) ||
      !Array.isArray(itens) ||
      itens.length !== Math.min(tamanho, Number(quantidade) - inicio)
    )
      throw new Error('A Accenture retornou uma página incompleta ou alterou o total de vagas.');
    total = Number(quantidade);
    for (const valor of itens) {
      const item = registro(valor);
      const url = linkOficial(texto(item['jobDetailUrl']).replace('{0}', 'br-pt'), [
        'www.accenture.com',
      ]);
      const locais = Array.isArray(item['location']) ? item['location'].map(texto) : [];
      const modelo = texto(item['remoteType']);
      guardar(vagas, {
        idExterno: texto(item['requisitionId']),
        titulo: texto(item['title']),
        empresa,
        url,
        localidade: [
          modalidadeInformada(modelo === 'Hybrid Eligible' ? 'Hybrid' : modelo),
          texto(item['country']),
          ...locais,
        ]
          .filter(Boolean)
          .join(' · '),
        // O campo updateDate indica atualização. Não usamos datas relativas como publicação.
        descricao: [texto(item['jobDescriptionClean']), texto(item['qualificationClean'])]
          .join(' ')
          .trim()
          .slice(0, 3000),
      });
    }
    if (vagas.size === total) return [...vagas.values()];
  }
  throw new Error('A Accenture excedeu 30 páginas. A lista parcial foi ignorada.');
}
