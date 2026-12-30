import {
  consultarDetalhes,
  tituloDeTi,
  type VagaColetada,
} from '../classificacao/classificador.ts';
import { normalizar } from '../classificacao/perfil.ts';
import {
  complementarVaga,
  dataPublicada,
  guardar,
  modalidadeInformada,
  obter,
  texto,
  type Registro,
} from './comum.ts';

// Só seguimos anúncios das duas listagens oficiais, nunca URLs arbitrárias encontradas no HTML.
const portais = new Map([
  ['cloudwalk', 'https://lp.cloudwalk.io/jobs'],
  ['rdstation', 'https://www.rdstation.com/trabalhe-conosco/'],
]);

function listar(html: string, empresa: string, cloudwalk: boolean) {
  const vagas = new Map<string, VagaColetada>();
  const lista = html.match(
    cloudwalk
      ? /<ul\b[^>]*class="jobs-webflow_cards[^"]*"[^>]*>([\s\S]*?)<\/ul>/i
      : /<ul\b[^>]*class="jobs"[^>]*>([\s\S]*?)<\/ul>/i,
  )?.[1];
  if (!lista) throw new Error('Listagem oficial de vagas não reconhecida.');
  const linhas = [...lista.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi)];
  const total = html.match(/Showing\s+(\d+)\s+positions?\b/i);
  if (!linhas.length || linhas.length > 300 || (cloudwalk && Number(total?.[1]) !== linhas.length))
    throw new Error('Listagem vazia ou incompleta no portal de carreiras.');
  // Os cartões da CloudWalk exibem o contrato. A modalidade está nos dados públicos da página.
  const modalidades = new Map<string, string>();
  if (cloudwalk)
    for (const m of html
      .replaceAll('\\"', '"')
      .matchAll(/"id":"([\w-]+)","title":[^{}]{0,800}?"location_type":"([^"]+)"/g))
      modalidades.set(m[1], modalidadeInformada(m[2]));
  for (const [, linha] of linhas) {
    const caminho = linha.match(/<a\b[^>]*\shref="([^"]+)"/i)?.[1] ?? '';
    const id = cloudwalk
      ? caminho.match(/^\/jobs\/[\w-]+-([\w-]{22})$/)?.[1]
      : caminho.match(/^https:\/\/atracaodetalentos\.totvs\.app\/vempratotvs\/(\d+)\/[\w-]+$/)?.[1];
    if (!id) throw new Error('Link de candidatura inesperado no portal de carreiras.');
    const titulo = texto(
      linha.match(
        cloudwalk ? /<p\b[^>]*cardTitle[^>]*>([\s\S]*?)<\/p>/i : /<a\b[^>]*>([\s\S]*?)<\/a>/i,
      )?.[1],
    );
    const meta = texto(
      linha.match(
        cloudwalk
          ? /<p\b[^>]*cardMeta[^>]*>([\s\S]*?)<\/p>/i
          : /<span\b[^>]*\blocation"[^>]*>([\s\S]*?)<\/span>/i,
      )?.[1],
    );
    const somenteContrato =
      cloudwalk &&
      /^(full time|part time|internship|contract|clt|pj|young apprentice)$/i.test(meta);
    const [local, contrato] = somenteContrato ? ['', meta] : meta.split(/\s*·\s*/);
    guardar(vagas, {
      idExterno: id,
      titulo,
      empresa,
      url: new URL(caminho, 'https://lp.cloudwalk.io').href,
      localidade: [modalidades.get(id), local].filter(Boolean).join(' · '),
      descricao: '',
      detalhes: { contratacao: contrato },
    });
  }
  return [...vagas.values()];
}

// Uma data sem hora representa o dia local inteiro. Não dependemos do fuso do servidor.
function dataDoPortal(valor: unknown, fim = false) {
  const data = texto(valor);
  if (/^\d{4}-\d\d-\d\d$/.test(data))
    return dataPublicada(data + (fim ? 'T23:59:59-03:00' : 'T00:00:00-03:00'));
  return dataPublicada(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d$/.test(data) ? data + '-03:00' : data);
}

function lerAnuncio(html: string, vaga: VagaColetada) {
  const canonico = html.match(/<link\b[^>]*rel="canonical"[^>]*href="([^"]+)"/i)?.[1];
  for (const m of html.matchAll(
    /<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi,
  )) {
    let dados;
    try {
      dados = JSON.parse(m[1].trim().replace(/;$/, ''));
    } catch {
      continue;
    }
    const itens = Array.isArray(dados?.['@graph']) ? dados['@graph'] : [dados];
    const item = itens.find((v: Registro) => v?.['@type'] === 'JobPosting');
    if (!item) continue;
    // A TOTVS fornece a URL canônica e a CloudWalk também fornece o identificador.
    if (
      (item.url ?? canonico) !== vaga.url ||
      (item.identifier?.value && String(item.identifier.value) !== vaga.idExterno) ||
      normalizar(texto(item.title)) !== normalizar(vaga.titulo)
    )
      throw new Error('O detalhe não corresponde ao anúncio da listagem.');
    const endereco = item.jobLocation?.address;
    const remoto = item.jobLocationType === 'TELECOMMUTE';
    const pais = texto(item.applicantLocationRequirements?.name) || texto(endereco?.addressCountry);
    vaga.localidade = [
      ...new Set(
        [
          vaga.localidade,
          remoto ? 'Remoto' : '',
          texto(endereco?.addressLocality),
          texto(endereco?.addressRegion),
          pais,
        ].filter(Boolean),
      ),
    ].join(' · ');
    vaga.descricao = texto(item.description).slice(0, 12000);
    vaga.publicadaEm = dataDoPortal(item.datePosted);
    const valor = item.baseSalary?.value;
    const faixa = [valor?.minValue ?? valor?.value, valor?.maxValue]
      .filter((v) => typeof v === 'number')
      .join(' – ');
    complementarVaga(vaga, {
      contratacao: vaga.detalhes?.contratacao || texto(item.employmentType),
      inscricoesAte: dataDoPortal(item.validThrough, true),
      requisitos: texto(item.qualifications),
      tecnologias: texto(item.skills),
      remuneracao: faixa
        ? [texto(item.baseSalary.currency), faixa, texto(valor.unitText)].filter(Boolean).join(' ')
        : undefined,
    });
    return;
  }
  throw new Error('Anúncio sem dados públicos JobPosting.');
}

export async function coletarPortalEstruturado(
  empresa: string,
  identificador: string,
  tipos?: string[],
) {
  const url = portais.get(identificador);
  if (!url) throw new Error('Portal de carreiras desconhecido.');
  const vagas = listar(await obter(url), empresa, identificador === 'cloudwalk');
  const prioridade = (v: VagaColetada) =>
    consultarDetalhes(v.titulo, tipos) ? 2 : tituloDeTi(v.titulo) ? 1 : 0;
  const selecionadas = vagas
    .filter((v) => prioridade(v) > 0)
    .sort((a, b) => prioridade(b) - prioridade(a));
  for (const vaga of selecionadas.slice(0, 30)) lerAnuncio(await obter(vaga.url), vaga);
  return vagas;
}
