import { textoDaPagina, normalizarLink } from '../coleta/leitura-html.ts';
import type { VagaColetada } from '../classificacao/classificador.ts';

// A Gupy inclui os dados no HTML inicial. Não executamos scripts de terceiros.
function vagasDoJsonGupy(html: string): Record<string, unknown>[] {
  const script = html.match(/<script\b[^>]*id=["']__NEXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/i);
  if (!script) return [];
  const pagina = JSON.parse(script[1]) as {
    props?: { pageProps?: { initialJobList?: { data?: unknown; jobs?: unknown } } };
  };
  const lista = pagina.props?.pageProps?.initialJobList;
  const vagas = lista?.data ?? lista?.jobs;
  return Array.isArray(vagas)
    ? vagas.filter((vaga): vaga is Record<string, unknown> => !!vaga && typeof vaga === 'object')
    : [];
}

export function extrairVagasGupy(html: string, empresa: string, base: string): VagaColetada[] {
  const vagas = vagasDoJsonGupy(html);
  if (
    !vagas.length &&
    !/nenhuma vaga encontrada|nenhuma vaga disponível/i.test(textoDaPagina(html))
  ) {
    throw new Error('Listagem pública da Gupy sem dados no formato esperado.');
  }
  return vagas.slice(0, 100).flatMap((item) => {
    const id = String(item['id'] ?? '');
    const titulo = String(item['name'] ?? '').trim();
    const url = normalizarLink(String(item['jobUrl'] ?? ''), base);
    if (!id || !titulo || !url) return [];
    const cidade = String(item['city'] ?? '');
    const estado = String(item['state'] ?? '');
    const pais = String(item['country'] ?? item['countryName'] ?? '');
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
