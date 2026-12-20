import { textoDaPagina, type ResumoVaga } from '../coleta/leitura-html.ts';
import type { VagaColetada } from '../classificacao/classificador.ts';
import { obterJson, obterTexto } from '../coleta/consultas.ts';
import { dataPublicada } from './comum.ts';
import { consultarDetalhes } from '../classificacao/classificador.ts';
// A consulta dos detalhes considera os níveis escolhidos no perfil.
// A busca começa pela listagem da empresa e só depois visita os anúncios escolhidos.
export async function coletarRecrutai(
  empresa: string,
  url: string,
  identificador: string,
  tipos?: string[],
): Promise<VagaColetada[]> {
  const pagina = new URL(url);
  const trecho = identificador;
  const dados = (await obterJson(
    `${pagina.origin}/company/public-jobs/${trecho}/*/*/*/?search=`,
  )) as { html?: string };
  if (typeof dados.html !== 'string')
    throw new Error('Listagem da Recrut.ai em formato inesperado.');
  // Conferimos se a lista de resumos combina com o conteúdo informado pela página.
  const resumos = extrairListagemRecrut(dados.html, pagina.origin);
  if (!resumos.length && !/Nossas vagas\s*\(0\)/i.test(textoDaPagina(dados.html)))
    throw new Error('Vagas da Recrut.ai não encontradas no formato esperado.');
  // Se o portal informa um total, uma mudança no HTML não pode ocultar parte das vagas.
  const total = textoDaPagina(dados.html).match(/Nossas vagas\s*\((\d+)\)/i);
  if (
    pagina.hostname === 'vemsermore.jobs.recrut.ai' &&
    total &&
    Number(total[1]) !== resumos.length
  )
    throw new Error('A Recrut.ai retornou uma listagem incompleta.');
  // O nível selecionado no perfil ajuda a limitar a quantidade de páginas de detalhes.
  const candidatas = resumos.filter((vaga) => consultarDetalhes(vaga.titulo, tipos));
  if (candidatas.length > 30 && pagina.hostname !== 'vemsermore.jobs.recrut.ai')
    throw new Error(
      'Muitas vagas selecionadas na Recrut.ai; consulta precisa de divisão em etapas.',
    );
  const vagas: VagaColetada[] = [];
  const detalhadas = candidatas.slice(0, 30);
  for (const resumo of detalhadas)
    vagas.push(extrairDetalheRecrut(await obterTexto(resumo.url, 'html'), resumo, empresa));
  // A Môre publica também bancos de talentos sem nível. Mantemos os resumos para
  // distinguir uma lista sem correspondências de uma empresa sem anúncios.
  if (pagina.hostname === 'vemsermore.jobs.recrut.ai') {
    for (const resumo of resumos) {
      if (detalhadas.includes(resumo)) continue;
      vagas.push({
        idExterno: resumo.id,
        titulo: resumo.titulo,
        empresa,
        url: resumo.url,
        localidade: '',
        descricao: '',
      });
    }
  }
  return vagas;
}

// O mapa agrupa as referências a uma vaga pelo código encontrado no link.
export function extrairListagemRecrut(html: string, base: string): ResumoVaga[] {
  const vagas = new Map<string, ResumoVaga>();
  const padrao = /<a\b[^>]*href=["']([^"']*?job\/([A-Z0-9]{4,20}))["'][^>]*>([\s\S]*?)<\/a>/gi;
  for (const item of html.matchAll(padrao)) {
    const id = item[2];
    let titulo = textoDaPagina(item[3]);
    // Quando o link traz apenas um convite para abrir a vaga, procuramos o título no conteúdo próximo.
    if (/^(ver oportunidade|saiba mais|candidatar|ver vaga)$/i.test(titulo)) {
      const anterior = html.slice(Math.max(0, item.index - 1800), item.index);
      const titulos = [...anterior.matchAll(/<h5\b[^>]*>([\s\S]*?)<\/h5>/gi)];
      titulo = textoDaPagina(titulos.at(-1)?.[1] ?? '')
        .replace(new RegExp(`^${id}\\s*`, 'i'), '')
        .trim();
    }
    if (!titulo) continue;
    const url = new URL(item[1], base).toString();
    if (new URL(url).origin !== new URL(base).origin) continue;
    vagas.set(id, { id, titulo, url });
  }
  return [...vagas.values()];
}

// A página individual completa o resumo obtido na etapa anterior.
export function extrairDetalheRecrut(
  html: string,
  resumo: ResumoVaga,
  empresa: string,
): VagaColetada {
  const inicio = html.indexOf('Descrição da Vaga');
  if (inicio < 0) throw new Error('Detalhes da vaga não encontrados na Recrut.ai.');
  const conteudo = textoDaPagina(html.slice(inicio, inicio + 18000)).slice(0, 3000);
  // Modalidade e localização ajudam a decidir se a oportunidade atende ao perfil.
  const modalidade =
    conteudo.match(/\b(Remoto|Remota|Home Office|Híbrido|Híbrida|Presencial)\b/i)?.[0] ?? '';
  const local =
    conteudo.match(/\b(?:Brasil|Brazil|BR|[A-ZÀ-Ú][a-zà-ú]+\s*[-/]\s*[A-Z]{2})\b/)?.[0] ?? '';
  // A descrição estruturada também pode informar o endereço e a publicação.
  const endereco =
    html.match(/"jobLocation"\s*:\s*\{[\s\S]{0,1200}?"address"\s*:\s*\{([^}]*)\}/i)?.[1] ?? '';
  const campos = [
    ...endereco.matchAll(/"address(?:Locality|Region|Country)"\s*:\s*"([^"]+)"/g),
  ].map((campo) => campo[1]);
  return {
    publicadaEm: dataPublicada(html.match(/"datePosted"\s*:\s*"([^"]+)"/)?.[1]),
    idExterno: resumo.id,
    titulo: resumo.titulo,
    empresa,
    url: resumo.url,
    localidade: [modalidade, ...(campos.length ? campos : [local])].filter(Boolean).join(' · '),
    descricao: conteudo,
  };
}
