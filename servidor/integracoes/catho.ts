import { textoDaPagina, normalizarLink, valorDaClasse } from '../coleta/leitura-html.ts';
import type { VagaColetada } from '../classificacao/classificador.ts';

export function extrairVagasCatho(html: string, empresa: string, base: string): VagaColetada[] {
  const itens = [
    ...html.matchAll(
      /<li\b(?=[^>]*\bdata-offer-item=["'](\d+)["'])[^>]*>([\s\S]*?)(?=<li\b(?=[^>]*\bdata-offer-item=)|$)/gi,
    ),
  ];
  if (!itens.length) throw new Error('Listagem da Catho não encontrada no formato esperado.');
  if (itens.length > 100) throw new Error('Listagem da Catho excedeu 100 anúncios.');
  const vagas = itens.flatMap((item) => {
    const trecho = item[2];
    const link = trecho.match(
      /<h2\b[^>]*class=["'][^"']*title_offer[^"']*["'][^>]*>[\s\S]*?<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/i,
    );
    const url = link ? normalizarLink(link[1], base) : null;
    const titulo = link ? textoDaPagina(link[2]) : '';
    if (!url || !titulo) return [];
    const texto = textoDaPagina(trecho).slice(0, 3000);
    return [
      {
        idExterno: item[1],
        titulo,
        empresa: valorDaClasse(trecho, 'company') || empresa,
        url,
        localidade: texto,
        descricao: texto,
      },
    ];
  });
  if (!vagas.length) throw new Error('Listagem da Catho não encontrada no formato esperado.');
  return vagas;
}
