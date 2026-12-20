import type { VagaColetada } from '../classificacao/classificador.ts';
import { guardar, dataPublicada, quadroPublico, registro, texto } from './comum.ts';

// A API de quadros públicos da Greenhouse envia a listagem inteira, inclusive acima de 100 vagas.
export async function coletarGreenhouse(
  empresa: string,
  identificador: string,
): Promise<VagaColetada[]> {
  const dados = await quadroPublico(
    `https://boards-api.greenhouse.io/v1/boards/${identificador}/jobs?content=true`,
  );
  const itens = dados['jobs'];
  if (
    !Array.isArray(itens) ||
    itens.length > 500 ||
    registro(dados['meta'])['total'] !== itens.length
  )
    throw new Error('A Greenhouse não confirmou o total de anúncios do quadro.');
  const vagas = new Map<string, VagaColetada>();
  for (const valor of itens) {
    const item = registro(valor);
    const url = texto(item['absolute_url']);
    if (!url.startsWith('https://')) throw new Error('Link inválido na Greenhouse.');
    // O conteúdo pode vir com as tags HTML codificadas como entidades.
    guardar(vagas, {
      idExterno: String(item['id'] ?? ''),
      titulo: texto(item['title']),
      empresa,
      url,
      localidade: texto((item['location'] as { name?: string })?.name),
      descricao: texto(texto(item['content'])).slice(0, 3000),
      publicadaEm: dataPublicada(item['first_published']),
    });
  }
  return [...vagas.values()];
}
