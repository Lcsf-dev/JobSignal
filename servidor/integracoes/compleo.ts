// O portal da EBIX pode retornar uma página sem vagas. Só aceitamos o vazio quando há confirmação no texto.
import type { VagaColetada } from '../classificacao/classificador.ts';
import { textoDaPagina } from '../coleta/leitura-html.ts';
import { consultarDetalhes } from '../classificacao/classificador.ts';
import { limitePaginas, obterJson, obter, guardar } from './comum.ts';
export function extrairPaginaCompleo(
  html: string,
  empresa: string,
  base: string,
): { vagas: VagaColetada[]; paginas: number[] } {
  const itens = [
    ...html.matchAll(
      /<h5\b[^>]*class=["'][^"']*\btitulo-vaga\b[^"']*["'][^>]*>([\s\S]*?)<\/h5>([\s\S]*?)<a\b[^>]*href=["'](\/Visualizar\/(\d+))["']/gi,
    ),
  ];
  if (!itens.length && !/Esta pesquisa não retornou resultados\./i.test(textoDaPagina(html)))
    throw new Error('Listagem Compleo em formato inesperado.');
  if (itens.length > 100) throw new Error('A página Compleo excedeu 100 anúncios.');
  return {
    vagas: itens.map((item) => ({
      idExterno: item[4],
      titulo: textoDaPagina(item[1]),
      empresa,
      url: new URL(item[3], base).toString(),
      localidade: textoDaPagina(item[2])
        .replace(/Publicada em:.*$/i, '')
        .trim(),
      descricao: '',
    })),
    paginas: [...html.matchAll(/\bdata-pagina=["'](\d+)["']/gi)].map((item) => Number(item[1])),
  };
}

export async function coletarCompleo(empresa: string, tipos?: string[]): Promise<VagaColetada[]> {
  const base = 'https://ebix.compleo.com.br';
  const vagas = new Map<string, VagaColetada>();
  for (let pagina = 1; pagina <= limitePaginas; pagina++) {
    const dados = await obterJson(`${base}/Pesquisar?page=${pagina}&pesquisa=`);
    if (dados['sucesso'] !== true || typeof dados['viewLista'] !== 'string')
      throw new Error('Consulta Compleo em formato inesperado.');
    const resultado = extrairPaginaCompleo(dados['viewLista'], empresa, base);
    if (!resultado.vagas.length && pagina > 1)
      throw new Error('O Compleo retornou página vazia durante a paginação.');
    for (const vaga of resultado.vagas) guardar(vagas, vaga);
    if (!resultado.paginas.some((numero) => numero > pagina)) {
      const selecionadas = [...vagas.values()].filter((vaga) =>
        consultarDetalhes(vaga.titulo, tipos),
      );
      if (selecionadas.length > 30)
        throw new Error('O Compleo excedeu 30 consultas de detalhes; divida a coleta em etapas.');
      for (const vaga of selecionadas) {
        const html = await obter(vaga.url);
        const inicio = html.search(/<div\b[^>]*class=["']visualizar-vaga["']/i);
        if (inicio < 0) throw new Error('Detalhe Compleo em formato inesperado.');
        vaga.descricao = textoDaPagina(html.slice(inicio).split(/<script\b|<footer\b/i)[0]).slice(
          0,
          3000,
        );
      }
      return [...vagas.values()];
    }
  }
  throw new Error('O Compleo excedeu o limite de paginação.');
}
