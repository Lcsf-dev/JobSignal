import type { VagaColetada } from '../classificacao/classificador.ts';
import { obterTexto } from '../coleta/consultas.ts';
// Percorre a listagem oficial brasileira e recusa páginas incompletas.
// A coleta da NTT DATA avança pela lista até alcançar o total de anúncios informado pelo portal.
export async function coletarNttData(empresa: string): Promise<VagaColetada[]> {
  const endereco = new URL('https://careers.nttdata.com/br/pt/search-results');
  endereco.searchParams.set('qcountry', 'Brazil');
  const vagas: VagaColetada[] = [];
  let total = 1;
  while (vagas.length < total) {
    if (vagas.length) endereco.searchParams.set('from', String(vagas.length));
    const pagina = extrairPaginaNttData(await obterTexto(endereco.toString(), 'html'), empresa);
    // Um total diferente entre páginas pode indicar que a listagem mudou durante a consulta.
    if (pagina.total > 500)
      throw new Error(
        'A NTT DATA excedeu 500 anúncios; a consulta foi interrompida com segurança.',
      );
    if (pagina.total < vagas.length)
      throw new Error('A paginação da NTT DATA mudou durante a consulta.');
    total = pagina.total;
    // Uma página vazia antes do fim impede o avanço e precisa ser tratada como falha.
    if (!pagina.quantidade && vagas.length < total)
      throw new Error('A NTT DATA retornou uma página vazia antes do fim da listagem.');
    vagas.push(...pagina.vagas);
    if (vagas.length > total || new Set(vagas.map((v) => v.idExterno)).size !== vagas.length)
      throw Error('A NTT DATA repetiu ou excedeu o total de vagas.');
  }
  return vagas;
}

// A leitura de uma página devolve as vagas e a contagem necessária para decidir se a busca continua.
export function extrairPaginaNttData(
  html: string,
  empresa: string,
): { total: number; quantidade: number; vagas: VagaColetada[] } {
  // Extraímos o trecho de dados do portal sem executar o JavaScript recebido.
  const conteudo = html.match(/phApp\.ddo\s*=\s*(\{[\s\S]*?\});\s*phApp\.experimentData/)?.[1];
  if (!conteudo) throw new Error('Dados de vagas da NTT DATA não encontrados na página oficial.');
  let dados: unknown;
  try {
    dados = JSON.parse(conteudo);
  } catch {
    throw new Error('Dados de vagas da NTT DATA estão em formato inválido.');
  }
  const busca = (
    dados as { eagerLoadRefineSearch?: { totalHits?: unknown; data?: { jobs?: unknown } } }
  )?.eagerLoadRefineSearch;
  if (
    !Number.isInteger(busca?.totalHits) ||
    Number(busca?.totalHits) < 0 ||
    !Array.isArray(busca?.data?.jobs)
  ) {
    throw new Error('Listagem da NTT DATA não encontrada no formato esperado.');
  }
  // Cada registro externo precisa ter os dados mínimos para formar um anúncio.
  const itens = busca.data.jobs as Array<Record<string, unknown>>;
  const vagas = itens.map((item) => {
    const id = item?.jobId;
    const titulo = item?.title;
    if (
      item?.country !== 'Brazil' ||
      typeof id !== 'string' ||
      !/^[a-z\d-]{4,80}$/i.test(id) ||
      typeof titulo !== 'string' ||
      !titulo.trim()
    ) {
      throw new Error('A NTT DATA retornou uma vaga fora do Brasil ou com dados incompletos.');
    }
    const publicadaEm =
      typeof item.postedDate === 'string' && Number.isFinite(Date.parse(item.postedDate))
        ? new Date(item.postedDate).toISOString()
        : undefined;
    // Um mesmo cargo pode aparecer em mais de uma localidade.
    const localidades = Array.isArray(item.multi_location)
      ? item.multi_location.filter((local): local is string => typeof local === 'string')
      : [];
    const localidade = [
      ...new Set(
        [item.remoteType, item.location, ...localidades].filter(
          (local): local is string => typeof local === 'string' && !!local.trim(),
        ),
      ),
    ]
      .join(' · ')
      .slice(0, 1000);
    // A descrição complementa os campos usados para reconhecer a modalidade e a área.
    const descricao = [item.descriptionTeaser, item.category]
      .filter((parte): parte is string => typeof parte === 'string' && !!parte.trim())
      .join(' · ')
      .slice(0, 3000);
    return {
      idExterno: id,
      titulo: titulo.trim(),
      empresa,
      url: `https://careers.nttdata.com/br/pt/job/${encodeURIComponent(id)}`,
      localidade,
      descricao,
      publicadaEm,
    };
  });
  return { total: Number(busca.totalHits), quantidade: itens.length, vagas };
}
