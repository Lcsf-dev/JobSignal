import type { VagaColetada } from '../classificacao/classificador.ts';
import {
  guardar,
  dataPublicada,
  quadroPublico,
  registro,
  texto,
  modalidadeInformada,
  linkOficial,
  complementarVaga,
} from './comum.ts';

// O portal de carreiras do Nubank aponta para a Ashby. O quadro antigo pode responder com zero vagas.
export async function coletarAshby(
  empresa: string,
  identificador: string,
): Promise<VagaColetada[]> {
  const quadroTi = ['nubank', 'docplanner', 'doctoralia-brasil'].includes(identificador);
  const dados = await quadroPublico(
    'https://api.ashbyhq.com/posting-api/job-board/' +
      identificador +
      (quadroTi ? '?includeCompensation=true' : ''),
  );
  const itens = dados['jobs'];
  if (!Array.isArray(itens) || itens.length > 500)
    throw new Error('Listagem Ashby inválida ou acima do limite.');
  const vagas = new Map<string, VagaColetada>();
  for (const valor of itens) {
    const item = registro(valor);
    if (item['isListed'] === false) continue;
    const url = linkOficial(item['jobUrl'], ['jobs.ashbyhq.com']);
    if (!new URL(url).pathname.startsWith('/' + identificador + '/'))
      throw new Error('Anúncio Ashby de outro quadro.');
    const enderecos = [
      item,
      ...(Array.isArray(item['secondaryLocations']) ? item['secondaryLocations'] : []),
    ];
    const locais = enderecos.map((valor) => {
      const local = registro(valor);
      const endereco = (local['address'] as { postalAddress?: Record<string, string> })
        ?.postalAddress;
      return [
        texto(local['location']),
        texto(endereco?.['addressRegion']),
        texto(endereco?.['addressCountry']),
      ]
        .filter(Boolean)
        .join(', ');
    });
    const vaga = {
      idExterno: texto(item['id']),
      titulo: texto(item['title']),
      empresa,
      url,
      localidade: [modalidadeInformada(item['workplaceType']), ...new Set(locais)]
        .filter(Boolean)
        .join(' · '),
      descricao: texto(item['descriptionPlain']).slice(0, quadroTi ? 12000 : 3000),
      publicadaEm: dataPublicada(item['publishedAt']),
    };
    if (quadroTi) {
      const link = new URL(url);
      if (link.pathname !== '/' + identificador + '/' + vaga.idExterno)
        throw new Error('Identificador Ashby não corresponde ao link.');
      vaga.url = link.origin + link.pathname;
      const valores = item['compensation'] as { compensationTierSummary?: string } | null;
      const contrato = texto(item['employmentType']);
      complementarVaga(vaga, {
        contratacao:
          (
            {
              FullTime: 'Tempo integral',
              PartTime: 'Tempo parcial',
              Intern: 'Estágio',
              Contract: 'Contrato',
            } as Record<string, string>
          )[contrato] ?? contrato,
        remuneracao:
          item['shouldDisplayCompensationOnJobPostings'] === true
            ? texto(valores?.compensationTierSummary)
            : undefined,
        inscricoesAte: texto(item['applicationDeadline']),
      });
    }
    guardar(vagas, vaga);
  }
  return [...vagas.values()];
}

// Os quadros do grupo podem publicar o mesmo código sob marcas diferentes.
// Apenas devolvemos o conjunto se os dois quadros confirmarem a leitura.
export async function coletarGrupoDocplanner() {
  const grupo = new Map<string, VagaColetada>();
  const links = new Set<string>();
  for (const [quadro, empresa] of [
    ['doctoralia-brasil', 'Doctoralia Brasil'],
    ['docplanner', 'Feegow / Docplanner'],
  ]) {
    try {
      for (const vaga of await coletarAshby(empresa, quadro)) {
        if (grupo.has(vaga.idExterno) || links.has(vaga.url)) continue;
        grupo.set(vaga.idExterno, vaga);
        links.add(vaga.url);
      }
    } catch (erro) {
      throw new Error(
        empresa + ' · ' + (erro instanceof Error ? erro.message : 'Falha na leitura do quadro.'),
      );
    }
  }
  return [...grupo.values()];
}
