import type { VagaColetada } from '../classificacao/classificador.ts';
import { textoPlano, obterJson } from '../coleta/consultas.ts';
// Filtra anúncios expirados antes de enviar os resultados ao classificador.
export function interpretarVagaRemotar(
  item: Record<string, unknown>,
  empresa: string,
): VagaColetada | null {
  if (
    item['active'] !== true ||
    item['expired'] === true ||
    typeof item['title'] !== 'string' ||
    !Number.isInteger(item['id'])
  )
    return null;
  const id = String(item['id']);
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
    const ultimaPagina = dados.meta?.last_page;
    if (
      !Array.isArray(dados.data) ||
      typeof ultimaPagina !== 'number' ||
      !Number.isInteger(ultimaPagina)
    )
      throw new Error('Listagem da Remotar em formato inesperado.');
    for (const item of dados.data) {
      const vaga = interpretarVagaRemotar(item, empresa);
      if (vaga) vagas.push(vaga);
    }
    if (pagina >= ultimaPagina) return vagas;
  }
  throw new Error('Remotar possui mais de cinco páginas; paginação precisa ser ampliada.');
}
