import type { VagaColetada } from '../classificacao/classificador.ts';
import { textoPlano, obterJson } from '../coleta/consultas.ts';
// Filtra anúncios expirados antes de enviar os resultados ao classificador.
// O leitor recebe um item do portal e devolve uma vaga ou um valor nulo para ignorá-lo.
export function interpretarVagaRemotar(
  item: Record<string, unknown>,
  empresa: string,
): VagaColetada | null {
  // Verificamos a situação do anúncio e os campos necessários para exibi-lo.
  if (
    item['active'] !== true ||
    item['expired'] === true ||
    typeof item['title'] !== 'string' ||
    !Number.isInteger(item['id'])
  )
    return null;
  const id = String(item['id']);
  // O endereço externo leva a pessoa ao site onde pode se candidatar.
  const link = String(item['externalLink'] ?? '');
  const publicadaEm =
    typeof item['createdAt'] === 'string' && Number.isFinite(Date.parse(item['createdAt']))
      ? new Date(item['createdAt']).toISOString()
      : undefined;
  return {
    idExterno: id,
    titulo: item['title'],
    empresa,
    url: link.startsWith('https://') ? link : `https://remotar.com.br/job/${id}`,
    localidade: [item['city'], item['state'], 'Remoto'].filter(Boolean).join(' · '),
    descricao: textoPlano(
      `${item['subtitle'] ?? ''} ${item['description'] ?? ''} ${item['moreInfos'] ?? ''}`,
    ),
    publicadaEm,
  };
}

// O coletor pede uma página de cada vez para reunir as vagas disponíveis.
export async function coletarRemotar(
  empresa: string,
  identificador: string,
): Promise<VagaColetada[]> {
  const vagas: VagaColetada[] = [];
  for (let pagina = 1; pagina <= 5; pagina++) {
    const dados = (await obterJson(
      `https://api.remotar.com.br/jobs?companyId=${identificador}&page=${pagina}&active=true`,
    )) as {
      data?: Array<Record<string, unknown>>;
      meta?: { last_page?: number };
    };
    // Conferimos os dados de paginação antes de decidir se ainda falta alguma página.
    const ultimaPagina = dados.meta?.last_page;
    if (
      !Array.isArray(dados.data) ||
      typeof ultimaPagina !== 'number' ||
      !Number.isInteger(ultimaPagina)
    )
      throw new Error('Listagem da Remotar em formato inesperado.');
    // Só acrescentamos ao resultado os itens que passaram pela leitura individual.
    for (const item of dados.data) {
      const vaga = interpretarVagaRemotar(item, empresa);
      if (vaga) vagas.push(vaga);
    }
    if (pagina >= ultimaPagina) return vagas;
  }
  throw new Error('Remotar possui mais de cinco páginas; paginação precisa ser ampliada.');
}
