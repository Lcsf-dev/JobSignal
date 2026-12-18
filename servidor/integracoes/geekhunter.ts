import { textoDaPagina, normalizarLink } from '../coleta/leitura-html.ts';
import type { VagaColetada } from '../classificacao/classificador.ts';

export function extrairVagasGeekHunter(
  html: string,
  empresa: string,
  base: string,
): VagaColetada[] {
  const scripts = [
    ...html.matchAll(
      /<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi,
    ),
  ];
  const vagas = new Map<string, VagaColetada>();
  for (const script of scripts) {
    let json: unknown;
    try {
      json = JSON.parse(script[1]);
    } catch {
      continue;
    }
    const listas: unknown[] = Array.isArray(json) ? json : [json];
    for (const lista of listas) {
      if (!lista || typeof lista !== 'object') continue;
      const item = lista as { '@type'?: unknown; itemListElement?: unknown };
      if (item['@type'] !== 'ItemList' || !Array.isArray(item.itemListElement)) continue;
      for (const entrada of item.itemListElement.slice(0, 100)) {
        if (!entrada || typeof entrada !== 'object') continue;
        const elemento = entrada as {
          url?: unknown;
          name?: unknown;
          item?: { url?: unknown; name?: unknown };
        };
        const linkBruto = String(elemento.url ?? elemento.item?.url ?? '');
        const url = normalizarLink(linkBruto, base);
        const titulo = String(elemento.name ?? elemento.item?.name ?? '').trim();
        if (!url || !titulo) continue;
        const chave = new URL(url).pathname;
        const posicao = html.indexOf(linkBruto);
        const texto =
          posicao >= 0
            ? textoDaPagina(html.slice(Math.max(0, posicao - 1800), posicao + 2400)).slice(0, 3000)
            : titulo;
        vagas.set(chave, {
          idExterno: chave,
          titulo,
          empresa,
          url,
          localidade: texto,
          descricao: texto,
        });
      }
    }
  }
  if (!vagas.size) throw new Error('Listagem GeekHunter não encontrada no formato esperado.');
  return [...vagas.values()];
}
