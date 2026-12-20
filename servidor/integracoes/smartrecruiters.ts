import { consultarDetalhes, type VagaColetada } from '../classificacao/classificador.ts';
import { guardar, dataPublicada, obterJson, registro, texto, linkOficial } from './comum.ts';

// O portal da Serasa usa o quadro da Experian. A API filtra o país, sem fixar modalidade ou nível.
const base = 'https://api.smartrecruiters.com/v1/companies/Experian/postings';
export async function coletarSmartRecruiters(
  empresa: string,
  tipos?: string[],
): Promise<VagaColetada[]> {
  const vagas = new Map<string, VagaColetada>();
  let total: number | undefined;
  for (let pagina = 0; pagina < 10; pagina++) {
    const inicio = pagina * 100;
    const dados = await obterJson(base + '?country=br&limit=100&offset=' + inicio);
    const itens = dados['content'];
    const quantidade = dados['totalFound'];
    if (
      !Number.isSafeInteger(quantidade) ||
      Number(quantidade) < 0 ||
      (total !== undefined && quantidade !== total) ||
      !Array.isArray(itens) ||
      itens.length !== Math.min(100, Number(quantidade) - inicio)
    )
      throw new Error('A SmartRecruiters não confirmou uma página completa.');
    total = Number(quantidade);
    for (const valor of itens) {
      const item = registro(valor);
      const id = String(item['id'] ?? '');
      const local = registro(item['location']);
      if (!/^\d+$/.test(id) || texto(local['country']).toLowerCase() !== 'br')
        throw new Error('Anúncio inesperado na SmartRecruiters.');
      const modalidade = local['hybrid']
        ? 'Híbrido'
        : local['remote']
          ? 'Remoto'
          : local['remote'] === false && local['hybrid'] === false
            ? 'Presencial'
            : '';
      guardar(vagas, {
        idExterno: id,
        titulo: texto(item['name']),
        empresa,
        url: 'https://jobs.smartrecruiters.com/Experian/' + id,
        localidade: [
          modalidade,
          texto(local['fullLocation']).replace(/,\s*,/g, ',') ||
            [texto(local['city']), texto(local['region']), 'Brasil'].filter(Boolean).join(', '),
        ]
          .filter(Boolean)
          .join(' · '),
        descricao: texto((item['department'] as { label?: string })?.label),
        publicadaEm: dataPublicada(item['releasedDate']),
      });
    }
    if (vagas.size === total) break;
  }
  if (vagas.size !== total) throw new Error('A SmartRecruiters excedeu o limite de páginas.');
  // O detalhe traz a descrição, os requisitos e o endereço completo da vaga.
  const lista = [...vagas.values()];
  for (const vaga of lista.filter((v) => consultarDetalhes(v.titulo, tipos)).slice(0, 30)) {
    const item = await obterJson(base + '/' + vaga.idExterno);
    if (String(item['id']) !== vaga.idExterno)
      throw new Error('Detalhe da SmartRecruiters não corresponde à vaga.');
    const secoes = registro(registro(item['jobAd'])['sections']);
    vaga.descricao = ['jobDescription', 'qualifications', 'additionalInformation']
      .map((chave) => texto((secoes[chave] as { text?: string })?.text))
      .filter(Boolean)
      .join(' ')
      .slice(0, 3000);
    vaga.url = linkOficial(item['postingUrl'], ['jobs.smartrecruiters.com']);
  }
  return lista;
}
