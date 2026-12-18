// O portal Vagas.com exibe vários anúncios no mesmo HTML. Cada bloco é lido separadamente.
import {
  textoDaPagina,
  decodificarAtributo,
  normalizarLink,
  valoresAtributo,
  valorDaClasse,
} from '../coleta/leitura-html.ts';
import type { VagaColetada } from '../classificacao/classificador.ts';

export function extrairVagasVagasCom(html: string, empresa: string, base: string): VagaColetada[] {
  // Procuramos as marcações que separam as vagas do restante da página.
  const blocos = html.split(/<li\b[^>]*class=["'][^"']*\bvaga\b[^"']*["'][^>]*>/i).slice(1);
  if (!blocos.length) throw new Error('Listagem do Vagas.com não encontrada no formato esperado.');
  if (blocos.length > 100) throw new Error('Listagem do Vagas.com excedeu 100 anúncios.');
  return blocos.flatMap((bloco) => {
    // O leitor extrai o link e o título do mesmo cartão.
    const link = bloco.match(
      /<a\b[^>]*class=["'][^"']*link-detalhes-vaga[^"']*["'][^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/i,
    );
    const url = link ? normalizarLink(link[1], base) : null;
    const titulo = link
      ? textoDaPagina(link[2]) || decodificarAtributo(valoresAtributo(link[0], 'title') ?? '')
      : '';
    // O identificador ajuda a reconhecer o anúncio quando o site for consultado novamente.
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
