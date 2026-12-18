// O leitor da Nerdin usa a posição dos anúncios no HTML para separar os cartões.
import {
  textoDaPagina,
  normalizarLink,
  valoresAtributo,
  valorDaClasse,
} from '../coleta/leitura-html.ts';
import type { VagaColetada } from '../classificacao/classificador.ts';

export function extrairVagasNerdin(html: string, empresa: string, base: string): VagaColetada[] {
  // Guardamos as posições iniciais antes de tentar interpretar os campos.
  const inicios = [
    ...html.matchAll(/<div\b(?=[^>]*class=["'][^"']*\bvaga-card\b)(?=[^>]*data-href=)[^>]*>/gi),
  ];
  if (!inicios.length) throw new Error('Listagem da Nerdin não encontrada no formato esperado.');
  if (inicios.length > 100) throw new Error('Listagem da Nerdin excedeu 100 anúncios.');
  return inicios.flatMap((inicio, indice) => {
    // O início do próximo cartão delimita o atual. O último usa um limite de segurança.
    const limite = inicios[indice + 1]?.index ?? inicio.index! + 12000;
    const bloco = html.slice(inicio.index! + inicio[0].length, limite);
    const href = valoresAtributo(inicio[0], 'data-href');
    const url = href ? normalizarLink(href, base) : null;
    const titulo = valorDaClasse(bloco, 'vaga-titulo');
    if (!href || !url || !titulo) return [];
    // O endereço fornece o código que permite reconhecer a vaga nas próximas buscas.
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
