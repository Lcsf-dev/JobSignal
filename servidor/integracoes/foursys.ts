// Cada cartão fornece um link original do LinkedIn. A coleta lê somente o portal da empresa.
import type { VagaColetada } from '../classificacao/classificador.ts';
import { textoDaPagina } from '../coleta/leitura-html.ts';
import { guardar } from './comum.ts';
// Um cartão reúne vários campos. Procuramos o trecho correspondente ao nome solicitado.
function campoFoursys(html: string, campo: string): string {
  return textoDaPagina(
    html.match(
      new RegExp(`<[^>]+class=["']cr-vagas-card__${campo}["'][^>]*>([\\s\\S]*?)<\\/[^>]+>`, 'i'),
    )?.[1] ?? '',
  );
}

// Cada cartão precisa fornecer uma identidade estável e um link para a vaga.
export function extrairFoursys(html: string, empresa: string): VagaColetada[] {
  const itens = [
    ...html.matchAll(/<article\b[^>]*class=["']cr-vagas-card["'][^>]*>([\s\S]*?)<\/article>/gi),
  ];
  if (!itens.length) throw new Error('Cartões Foursys não encontrados; consulte a página oficial.');
  if (itens.length > 100) throw new Error('A Foursys excedeu 100 cartões.');
  const vagas = new Map<string, VagaColetada>();
  for (const item of itens) {
    // O endereço permite identificar a oportunidade mesmo quando o texto do anúncio muda.
    const href = item[1].match(
      /<a\b[^>]*href=["'](https:\/\/www\.linkedin\.com\/jobs\/view\/\d+\/?)["']/i,
    )?.[1];
    const id = href?.match(/\/view\/(\d+)/)?.[1];
    if (!href || !id) throw new Error('Link Foursys em formato inesperado.');
    const localidade =
      item[1].match(/<p\b[^>]*class=["']cr-vagas-card__location["'][^>]*>([\s\S]*?)<\/p>/i)?.[1] ??
      '';
    // Reunimos as modalidades encontradas no cartão para que o classificador possa reconhecê-las.
    const modalidades = [
      ...item[1].matchAll(
        /<span\b[^>]*class=["'][^"']*cr-vagas-card__tag\b[^"']*["'][^>]*>([\s\S]*?)<\/span>/gi,
      ),
    ].map((item) => textoDaPagina(item[1]));
    guardar(vagas, {
      idExterno: id,
      titulo: campoFoursys(item[1], 'title'),
      empresa,
      url: href,
      localidade: [textoDaPagina(localidade), ...modalidades].filter(Boolean).join(' · '),
      descricao: campoFoursys(item[1], 'level'),
    });
  }
  return [...vagas.values()];
}
