// Lemos o HTML que o navegador remoto devolve depois de aplicar o filtro da APInfo.
import { textoDaPagina, normalizarLink, valorDaClasse } from '../coleta/leitura-html.ts';
import type { VagaColetada } from '../classificacao/classificador.ts';

export function extrairVagasApinfo(html: string, empresa: string, base: string): VagaColetada[] {
  // A classe de cada cartão indica onde começa um anúncio na página.
  const blocos = html
    .split(/<div\b[^>]*class=["'][^"']*box-vagas\s+linha\s+pd[^"']*["'][^>]*>/i)
    .slice(1);
  if (!blocos.length) throw new Error('Listagem da APInfo não encontrada no formato esperado.');
  if (blocos.length > 100) throw new Error('Listagem da APInfo excedeu 100 anúncios.');
  // flatMap permite ignorar um bloco incompleto devolvendo uma lista vazia.
  return blocos.flatMap((bloco) => {
    const href = bloco.match(
      /<a\b[^>]*href=["']([^"']*enviecv\.cfm\?[^"']*codvaga=(\d+)[^"']*)["']/i,
    );
    const url = href ? normalizarLink(href[1], base) : null;
    if (!href || !url) return [];
    const cargo =
      bloco.match(/<div\b(?=[^>]*class=["'][^"']*\bcargo\b)[^>]*>([\s\S]*?)<\/div>/i)?.[1] ?? '';
    // Removemos os marcadores do campo de cargo para que o título contenha apenas o nome da função.
    const cargoSemMarcadores = cargo
      .replace(/<span\b(?=[^>]*class=["'][^"']*\bhighlight\b)[^>]*>\s*<\/span>/gi, '')
      .replace(/<[^>]*>/g, '');
    const titulo =
      textoDaPagina(cargoSemMarcadores) ||
      valorDaClasse(bloco, 'cargo') ||
      textoDaPagina(bloco.match(/<h[23]\b[^>]*>([\s\S]*?)<\/h[23]>/i)?.[1] ?? '');
    // O texto do cartão complementa o título na etapa de classificação.
    const texto = textoDaPagina(bloco).slice(0, 3000);
    if (!titulo) return [];
    return [{ idExterno: href[2], titulo, empresa, url, localidade: texto, descricao: texto }];
  });
}
