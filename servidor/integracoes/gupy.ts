import { textoDaPagina, normalizarLink } from '../coleta/leitura-html.ts';
import type { VagaColetada } from '../classificacao/classificador.ts';

// A Gupy inclui os dados no HTML inicial. Não executamos scripts de terceiros.
// Além dos elementos visíveis, a página inclui um bloco de dados chamado __NEXT_DATA__.
function vagasDoJsonGupy(html: string): Record<string, unknown>[] {
  const script = html.match(/<script\b[^>]*id=["']__NEXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/i);
  if (!script) return [];
  const pagina = JSON.parse(script[1]) as {
    props?: { pageProps?: { initialJobList?: { data?: unknown; jobs?: unknown } } };
  };
  // Percorremos a estrutura da página até encontrar a lista de oportunidades.
  const lista = pagina.props?.pageProps?.initialJobList;
  const vagas = lista?.data ?? lista?.jobs;
  return Array.isArray(vagas)
    ? vagas.filter((vaga): vaga is Record<string, unknown> => !!vaga && typeof vaga === 'object')
    : [];
}

// A leitura da Gupy precisa distinguir uma página reconhecida de uma resposta inesperada.
export function extrairVagasGupy(html: string, empresa: string, base: string): VagaColetada[] {
  const vagas = vagasDoJsonGupy(html);
  if (
    !vagas.length &&
    !/nenhuma vaga encontrada|nenhuma vaga disponível/i.test(textoDaPagina(html))
  ) {
    throw new Error('Listagem pública da Gupy sem dados no formato esperado.');
  }
  return vagas.slice(0, 100).flatMap((item) => {
    // Conferimos se o anúncio tem identificador, título e endereço antes de incluí-lo.
    const id = String(item['id'] ?? '');
    const titulo = String(item['name'] ?? '').trim();
    const url = normalizarLink(String(item['jobUrl'] ?? ''), base);
    if (!id || !titulo || !url) return [];
    const cidade = String(item['city'] ?? '');
    const estado = String(item['state'] ?? '');
    const pais = String(item['country'] ?? item['countryName'] ?? '');
    // Modalidade e país são informações diferentes. Trabalho remoto por si só não confirma residência no Brasil.
    const remoto = String(item['workplaceType'] ?? '').toLowerCase() === 'remote';
    const brasil =
      /^(br|brasil|brazil)$/i.test(pais) ||
      /^(AC|AL|AP|AM|BA|CE|DF|ES|GO|MA|MT|MS|MG|PA|PB|PR|PE|PI|RJ|RN|RS|RO|RR|SC|SP|SE|TO)$/i.test(
        estado,
      );
    const modalidade = remoto ? 'Remoto' : String(item['workplaceType'] ?? '');
    const localidade = [modalidade, cidade, estado, brasil ? 'Brasil' : pais]
      .filter(Boolean)
      .join(' · ');
    // A data de publicação do anúncio pode ser diferente do dia em que ele foi encontrado.
    const publicada = String(item['publishedDate'] ?? '');
    return [
      {
        idExterno: id,
        titulo,
        empresa: String(item['careerPageName'] ?? empresa),
        url,
        localidade,
        descricao: textoDaPagina(String(item['description'] ?? '')),
        ...(Number.isFinite(Date.parse(publicada))
          ? { publicadaEm: new Date(publicada).toISOString() }
          : {}),
      },
    ];
  });
}
