import type { VagaColetada } from '../classificacao/classificador.ts';
import { textoPlano, obterJson } from '../coleta/consultas.ts';
// Evita processar anúncios sem identificador ou link HTTPS.
export async function coletarGreenhouse(
  empresa: string,
  identificador: string,
): Promise<VagaColetada[]> {
  const dados = (await obterJson(
    `https://boards-api.greenhouse.io/v1/boards/${identificador}/jobs?content=true`,
  )) as { jobs?: Array<Record<string, unknown>> };
  if (!Array.isArray(dados.jobs)) throw new Error('Formato inesperado da API Greenhouse.');
  if (dados.jobs.length > 100)
    throw new Error('Fonte com mais de 100 vagas; paginação ainda não suportada.');
  if (
    dados.jobs.some(
      (item) =>
        item.id == null || !item.title || !String(item.absolute_url ?? '').startsWith('https://'),
    )
  )
    throw Error('A Greenhouse retornou um anúncio incompleto.');
  return dados.jobs
    .map((item) => ({
      idExterno: String(item.id ?? ''),
      titulo: String(item.title ?? ''),
      empresa,
      url: String(item.absolute_url ?? ''),
      localidade: String((item.location as { name?: string } | undefined)?.name ?? ''),
      descricao: textoPlano(item.content),
    }))
    .filter((vaga) => vaga.idExterno && vaga.titulo && vaga.url.startsWith('https://'));
}
