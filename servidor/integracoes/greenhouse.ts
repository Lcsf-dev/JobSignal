import type { VagaColetada } from '../classificacao/classificador.ts';
import {
  guardar,
  dataPublicada,
  quadroPublico,
  registro,
  texto,
  complementarVaga,
  linkOficial,
} from './comum.ts';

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
    const quadroTi = ['ifoodcarreiras', 'gympass', 'quintoandar'].includes(identificador);
    const url = texto(item['absolute_url']);
    if (!url.startsWith('https://')) throw new Error('Link inválido na Greenhouse.');
    // O conteúdo pode vir com as tags HTML codificadas como entidades.
    const vaga = {
      idExterno: String(item['id'] ?? ''),
      titulo: texto(item['title']),
      empresa,
      url,
      localidade: texto((item['location'] as { name?: string })?.name),
      descricao: texto(texto(item['content'])).slice(0, quadroTi ? 12000 : 3000),
      publicadaEm: dataPublicada(item['first_published']),
    };
    if (quadroTi) {
      const link = new URL(linkOficial(url, ['job-boards.greenhouse.io', 'boards.greenhouse.io']));
      if (link.pathname !== '/' + identificador + '/jobs/' + vaga.idExterno)
        throw new Error('Link e identificador Greenhouse não correspondem.');
      vaga.url = link.origin + link.pathname;
      const campos = Array.isArray(item['metadata']) ? item['metadata'].map(registro) : [];
      complementarVaga(vaga, {
        contratacao: texto(campos.find((c) => c['name'] === 'Tipo de contrato')?.['value']),
        inscricoesAte: texto(item['application_deadline']),
      });
    }
    guardar(vagas, vaga);
  }
  return [...vagas.values()];
}
