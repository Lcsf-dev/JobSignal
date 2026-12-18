// A CWI fornece os links na listagem e os dados completos nas páginas individuais.
import { textoDaPagina, type ResumoVaga } from '../coleta/leitura-html.ts';
import type { VagaColetada } from '../classificacao/classificador.ts';

export function extrairLinksCwi(html: string): ResumoVaga[] {
  // O conjunto guarda um único caminho por vaga, mesmo que o cartão repita o link.
  const caminhos = new Map<string, ResumoVaga>();
  for (const item of html.matchAll(
    /href="(https:\/\/cwi\.com\.br\/talentos\/oportunidade\/([a-z\d-]+))"/gi,
  )) {
    caminhos.set(item[2], { id: item[2], titulo: '', url: item[1] });
  }
  if (!caminhos.size) throw new Error('Listagem de oportunidades da CWI não encontrada.');
  if (caminhos.size > 40) throw new Error('Listagem da CWI excedeu o tamanho esperado.');
  return [...caminhos.values()];
}

// O resumo identifica a vaga cuja página de detalhes estamos lendo.
export function extrairDetalheCwi(html: string, resumo: ResumoVaga, empresa: string): VagaColetada {
  const inicio = html.indexOf('<main id="content"');
  if (inicio < 0) throw new Error('Detalhes da vaga não encontrados na CWI.');
  const trecho = html.slice(inicio, inicio + 18000);
  const titulo = textoDaPagina(trecho.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i)?.[1] ?? '').replace(
    /^Oportunidade:\s*/i,
    '',
  );
  if (!titulo) throw new Error('Título da vaga não encontrado na CWI.');
  // Juntamos a modalidade e a descrição ao título para a análise do perfil.
  const modalidade = textoDaPagina(
    trecho.match(/class="pills__pill"[^>]*>([\s\S]*?)<\/span>/i)?.[1] ?? '',
  );
  const descricao = textoDaPagina(trecho).slice(0, 3000);
  return {
    idExterno: resumo.id,
    titulo,
    empresa,
    url: resumo.url,
    localidade: [
      modalidade,
      descricao.match(/\b(?:Brasil|Brazil|BR|[A-ZÀ-Ú][a-zà-ú]+\s*[-/]\s*[A-Z]{2})\b/)?.[0],
    ]
      .filter(Boolean)
      .join(' · '),
    descricao,
  };
}
