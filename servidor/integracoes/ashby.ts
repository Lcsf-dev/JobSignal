import type { VagaColetada } from '../classificacao/classificador.ts';
import {
  guardar,
  dataPublicada,
  quadroPublico,
  registro,
  texto,
  modalidadeInformada,
  linkOficial,
} from './comum.ts';

// O portal de carreiras do Nubank aponta para a Ashby. O quadro antigo pode responder com zero vagas.
export async function coletarAshby(
  empresa: string,
  identificador: string,
): Promise<VagaColetada[]> {
  const dados = await quadroPublico(
    'https://api.ashbyhq.com/posting-api/job-board/' + identificador,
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
    guardar(vagas, {
      idExterno: texto(item['id']),
      titulo: texto(item['title']),
      empresa,
      url,
      localidade: [modalidadeInformada(item['workplaceType']), ...new Set(locais)]
        .filter(Boolean)
        .join(' · '),
      descricao: texto(item['descriptionPlain']).slice(0, 3000),
      publicadaEm: dataPublicada(item['publishedAt']),
    });
  }
  return [...vagas.values()];
}
