// Esta integração usa o HTML da Catho recebido por coleta/fontes.ts.
import { textoDaPagina, normalizarLink, valorDaClasse } from '../coleta/leitura-html.ts';
import type { VagaColetada } from '../classificacao/classificador.ts';

export function extrairVagasCatho(html: string, empresa: string, base: string): VagaColetada[] {
  // Cada trecho encontrado corresponde a um possível cartão de vaga.
  const itens = [
    ...html.matchAll(
      /<li\b(?=[^>]*\bdata-offer-item=["'](\d+)["'])[^>]*>([\s\S]*?)(?=<li\b(?=[^>]*\bdata-offer-item=)|$)/gi,
    ),
  ];
  if (!itens.length) throw new Error('Listagem da Catho não encontrada no formato esperado.');
  if (itens.length > 100) throw new Error('Listagem da Catho excedeu 100 anúncios.');
  const vagas = itens.flatMap((item) => {
    // Usamos apenas o trecho daquele cartão para manter juntos o link e o título corretos.
    const trecho = item[2];
    const link = trecho.match(
      /<h2\b[^>]*class=["'][^"']*title_offer[^"']*["'][^>]*>[\s\S]*?<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/i,
    );
    const url = link ? normalizarLink(link[1], base) : null;
    const titulo = link ? textoDaPagina(link[2]) : '';
    // Ignoramos cartões sem os dados mínimos para abrir e identificar a vaga.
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
  // Encontrar cartões sem conseguir ler nenhum deles indica que o formato do site pode ter mudado.
  if (!vagas.length) throw new Error('Listagem da Catho não encontrada no formato esperado.');
  return vagas;
}
