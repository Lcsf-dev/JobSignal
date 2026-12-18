// Cada anúncio do InfoJobs precisa ser separado antes de lermos a empresa e o cargo.
import {
  textoDaPagina,
  normalizarLink,
  valoresAtributo,
  valorDaClasse,
} from '../coleta/leitura-html.ts';
import type { VagaColetada } from '../classificacao/classificador.ts';

export function extrairVagasInfojobs(html: string, empresa: string, base: string): VagaColetada[] {
  // Os marcadores indicam onde começa cada cartão no HTML.
  const marcadores = [
    ...html.matchAll(/<div\b(?=[^>]*\bdata-id=["'](\d+)["'])(?=[^>]*\bjs_vacancyLoad\b)[^>]*>/gi),
  ];
  if (!marcadores.length)
    throw new Error('Listagem do InfoJobs não encontrada no formato esperado.');
  if (marcadores.length > 100) throw new Error('Listagem do InfoJobs excedeu 100 anúncios.');
  return marcadores.flatMap((marcador, indice) => {
    // Limitamos o trecho ao cartão atual para não aproveitar dados do anúncio seguinte.
    const trecho = html.slice(
      marcador.index,
      marcadores[indice + 1]?.index ?? marcador.index + 12000,
    );
    const id = marcador[1];
    const href =
      valoresAtributo(trecho, 'data-href') ??
      trecho.match(/<a\b[^>]*href=["']([^"']*__\d+\.aspx[^"']*)["']/i)?.[1];
    // O link é completado e conferido antes de aparecer na interface.
    const url = href ? normalizarLink(href, base) : null;
    const titulo =
      valorDaClasse(trecho, 'js_vacancyTitle') ||
      textoDaPagina(trecho.match(/<h[23]\b[^>]*>([\s\S]*?)<\/h[23]>/i)?.[1] ?? '');
    if (!id || !url || !titulo) return [];
    const texto = textoDaPagina(trecho).slice(0, 3000);
    // Usamos a empresa anunciada no cartão quando essa informação está disponível.
    const empresaAnuncio =
      textoDaPagina(
        trecho.match(/<a\b[^>]*class=["'][^"']*company[^"']*["'][^>]*>([\s\S]*?)<\/a>/i)?.[1] ?? '',
      ) || empresa;
    return [
      { idExterno: id, titulo, empresa: empresaAnuncio, url, localidade: texto, descricao: texto },
    ];
  });
}
