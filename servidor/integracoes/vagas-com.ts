import {
  textoDaPagina,
  decodificarAtributo,
  normalizarLink,
  valoresAtributo,
  valorDaClasse,
} from '../coleta/leitura-html.ts';
import type { VagaColetada } from '../classificacao/classificador.ts';

export function extrairVagasVagasCom(html: string, empresa: string, base: string): VagaColetada[] {
  const blocos = html.split(/<li\b[^>]*class=["'][^"']*\bvaga\b[^"']*["'][^>]*>/i).slice(1);
  if (!blocos.length) throw new Error('Listagem do Vagas.com não encontrada no formato esperado.');
  if (blocos.length > 100) throw new Error('Listagem do Vagas.com excedeu 100 anúncios.');
  return blocos.flatMap((bloco) => {
    const link = bloco.match(
      /<a\b[^>]*class=["'][^"']*link-detalhes-vaga[^"']*["'][^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/i,
    );
    const url = link ? normalizarLink(link[1], base) : null;
    const titulo = link
      ? textoDaPagina(link[2]) || decodificarAtributo(valoresAtributo(link[0], 'title') ?? '')
      : '';
    const id = valoresAtributo(link?.[0] ?? '', 'data-id-vaga') ?? url?.match(/v(\d+)/)?.[1] ?? '';
    if (!url || !titulo || !id) return [];
    const texto = textoDaPagina(bloco).slice(0, 3000);
    return [
      {
        idExterno: id,
        titulo,
        empresa: valorDaClasse(bloco, 'emprVaga') || empresa,
        url,
        localidade: texto,
        descricao: texto,
      },
    ];
  });
}
