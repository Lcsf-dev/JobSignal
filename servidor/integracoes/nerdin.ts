import {
  textoDaPagina,
  normalizarLink,
  valoresAtributo,
  valorDaClasse,
} from '../coleta/leitura-html.ts';
import type { VagaColetada } from '../classificacao/classificador.ts';

export function extrairVagasNerdin(html: string, empresa: string, base: string): VagaColetada[] {
  const inicios = [
    ...html.matchAll(/<div\b(?=[^>]*class=["'][^"']*\bvaga-card\b)(?=[^>]*data-href=)[^>]*>/gi),
  ];
  if (!inicios.length) throw new Error('Listagem da Nerdin não encontrada no formato esperado.');
  if (inicios.length > 100) throw new Error('Listagem da Nerdin excedeu 100 anúncios.');
  return inicios.flatMap((inicio, indice) => {
    const limite = inicios[indice + 1]?.index ?? inicio.index! + 12000;
    const bloco = html.slice(inicio.index! + inicio[0].length, limite);
    const href = valoresAtributo(inicio[0], 'data-href');
    const url = href ? normalizarLink(href, base) : null;
    const titulo = valorDaClasse(bloco, 'vaga-titulo');
    if (!href || !url || !titulo) return [];
    const id = href.match(/(\d+)(?:\.php)?(?:[?#]|$)/)?.[1] ?? url;
    const texto = textoDaPagina(bloco).slice(0, 3000);
    return [
      {
        idExterno: id,
        titulo,
        empresa: valorDaClasse(bloco, 'vaga-empresa-nome') || empresa,
        url,
        localidade: texto,
        descricao: texto,
      },
    ];
  });
}
