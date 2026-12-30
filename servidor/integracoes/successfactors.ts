import { consultarDetalhes, type VagaColetada } from '../classificacao/classificador.ts';
import { decodificarAtributo } from '../coleta/leitura-html.ts';
import { guardar, dataPublicada, obter, texto, modalidadeInformada } from './comum.ts';

const base = 'https://jobs.gft.com/go/brazil/4412501/';

// A GFT publica dia, mês abreviado em português e ano. Usamos o fuso de Brasília.
function dataDaLista(valor: string) {
  const partes = valor.match(/(\d{1,2}) de (\w{3})\.? de (\d{4})/i);
  if (!partes) return;
  const mes =
    'jan fev mar abr mai jun jul ago set out nov dez'.split(' ').indexOf(partes[2].toLowerCase()) +
    1;
  if (mes)
    return dataPublicada(
      partes[3] +
        '-' +
        String(mes).padStart(2, '0') +
        '-' +
        partes[1].padStart(2, '0') +
        'T00:00:00-03:00',
    );
}

// Uma linha pode ter dois links, um para celular e outro para computador. Só lemos o primeiro.
export async function coletarSuccessFactors(
  empresa: string,
  tipos?: string[],
): Promise<VagaColetada[]> {
  const vagas = new Map<string, VagaColetada>();
  let total: number | undefined;
  for (let pagina = 0; pagina < 10; pagina++) {
    const endereco =
      pagina === 0 ? base : base + vagas.size + '/?q=&sortColumn=referencedate&sortDirection=desc';
    const html = await obter(endereco);
    const faixa = texto(
      html.match(/<span class="paginationLabel"[^>]*>([\s\S]*?)<\/span>/i)?.[1],
    ).match(/(\d+)\s*[–-]\s*(\d+)\s+de\s+(\d+)/i);
    const linhas = [...html.matchAll(/<tr\b[^>]*class="data-row"[^>]*>([\s\S]*?)<\/tr>/gi)];
    if (
      !linhas.length &&
      !pagina &&
      /não há vagas abertas|nenhum resultado encontrado|\b0 resultados encontrados/i.test(
        texto(html),
      )
    )
      return [];
    if (
      !faixa ||
      !linhas.length ||
      Number(faixa[1]) !== vagas.size + 1 ||
      Number(faixa[2]) !== vagas.size + linhas.length ||
      (total !== undefined && total !== Number(faixa[3]))
    )
      throw new Error('A GFT não confirmou o intervalo de vagas na página.');
    total = Number(faixa[3]);
    for (const [, linha] of linhas) {
      // A listagem brasileira também contém anúncios com o prefixo /Peru/.
      const link = linha.match(
        /<a\b[^>]*\shref="(\/(?:Peru\/)?job\/[^"]+\/(\d+)\/)"[^>]*>([\s\S]*?)<\/a>/i,
      );
      if (!link) throw new Error('Anúncio da GFT sem link de candidatura.');
      const local = texto(linha.match(/<span class="jobLocation">([^<]*)/i)?.[1]);
      const modelo = modalidadeInformada(linha.match(/<span class="jobShifttype">([^<]*)/i)?.[1]);
      guardar(vagas, {
        idExterno: link[2],
        titulo: texto(link[3]),
        empresa,
        url: new URL(decodificarAtributo(link[1]), base).href,
        localidade: [modelo, local].filter(Boolean).join(' · '),
        descricao: '',
        publicadaEm: dataDaLista(
          texto(linha.match(/<span class="jobDate visible-phone">([^<]*)/i)?.[1]),
        ),
      });
    }
    if (vagas.size === total) break;
  }
  if (vagas.size !== total) throw new Error('A GFT excedeu o limite de páginas.');
  const lista = [...vagas.values()];
  for (const vaga of lista.filter((v) => consultarDetalhes(v.titulo, tipos)).slice(0, 30)) {
    const html = await obter(vaga.url);
    const trecho = html.split(/<span\b[^>]*itemprop="description"[^>]*>/i)[1];
    if (!trecho) throw new Error('Descrição da vaga da GFT não encontrada.');
    vaga.descricao = texto(trecho.split(/<script\b|<footer\b|<div class="apply/i)[0]).slice(
      0,
      3000,
    );
  }
  return lista;
}
