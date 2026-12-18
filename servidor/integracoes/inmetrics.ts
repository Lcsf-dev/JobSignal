// A página pública contém uma lista em JSON. Conferimos o total antes de consultar detalhes dos níveis selecionados.
import type { VagaColetada } from '../classificacao/classificador.ts';
import { textoDaPagina } from '../coleta/leitura-html.ts';
import { consultarDetalhes } from '../classificacao/classificador.ts';
import { obterTexto } from '../coleta/consultas.ts';
import { modalidadeInformada } from './comum.ts';
const base = 'https://inmetrics.gupy.io/';
type Registro = Record<string, unknown>;

// Os campos só podem ser lidos depois de confirmarmos que a resposta é um objeto.
function registro(valor: unknown): Registro {
  if (!valor || typeof valor !== 'object' || Array.isArray(valor)) {
    throw new Error('Dados da Inmetrics em formato inesperado.');
  }
  return valor as Registro;
}

// Uma propriedade de outro tipo não deve aparecer na interface como texto do anúncio.
function texto(valor: unknown): string {
  return typeof valor === 'string' ? textoDaPagina(valor) : '';
}

// Lemos os dados incorporados ao HTML e conferimos se o subdomínio corresponde à Inmetrics.
function dadosDaPagina(html: string): Registro {
  const script = html.match(/<script\b[^>]*id=["']__NEXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/i);
  if (!script) throw new Error('Dados públicos da Inmetrics não encontrados.');
  const dados = registro(registro(registro(JSON.parse(script[1]))['props'])['pageProps']);
  if (dados['subdomain'] !== 'inmetrics') throw new Error('A página não pertence à Inmetrics.');
  return dados;
}

// A consulta de páginas passa pelas mesmas regras de rede usadas na coleta.
function obterPagina(url: string) {
  return obterTexto(url, 'html', undefined, {}, false);
}
// Combinamos os nomes de localização disponíveis na resposta do portal.
function localidade(modalidade: unknown, endereco: Registro): string {
  const traduzida = modalidadeInformada(modalidade);
  return [traduzida, texto(endereco['city']), texto(endereco['state']), texto(endereco['country'])]
    .filter(Boolean)
    .join(' · ');
}

// A primeira etapa transforma a listagem em resumos das oportunidades.
export function extrairListagemInmetrics(html: string, empresa: string): VagaColetada[] {
  const dados = dadosDaPagina(html);
  if (!Array.isArray(dados['jobs']))
    throw new Error('Listagem da Inmetrics em formato inesperado.');
  const itens = dados['jobs'];
  if (itens.length > 500) throw new Error('A Inmetrics excedeu 500 anúncios.');
  // A paginação visual é feita no navegador; o HTML contém a lista completa.
  // A quantidade e a página informadas ajudam a detectar uma lista incompleta.
  const pagina = textoDaPagina(html);
  const total = pagina.match(/\b(\d+)\s+(?:vagas? encontradas?|jobs? found)\b/i);
  if (
    total
      ? Number(total[1]) !== itens.length
      : itens.length > 0 || !/não há vagas|nenhuma vaga|no jobs/i.test(pagina)
  ) {
    throw new Error('A listagem da Inmetrics está incompleta ou sem confirmação do total.');
  }
  // O conjunto de identificadores permite detectar anúncios repetidos.
  const identificadores = new Set<string>();
  return itens.map((valor) => {
    const item = registro(valor);
    const id = item['id'];
    const titulo = texto(item['title']);
    if (
      !Number.isSafeInteger(id) ||
      Number(id) <= 0 ||
      !titulo ||
      identificadores.has(String(id))
    ) {
      throw new Error('Anúncio da Inmetrics inválido ou repetido.');
    }
    identificadores.add(String(id));
    const trabalho = registro(item['workplace']);
    return {
      idExterno: String(id),
      titulo,
      empresa,
      url: `${base}jobs/${id}`,
      localidade: localidade(trabalho['workplaceType'], registro(trabalho['address'])),
      descricao: texto(item['department']),
    };
  });
}

// Na segunda etapa, abrimos as vagas cujo nível corresponde ao perfil.
export async function coletarInmetrics(empresa: string, tipos?: string[]): Promise<VagaColetada[]> {
  const vagas = extrairListagemInmetrics(await obterPagina(base), empresa);
  const selecionadas = vagas.filter((vaga) => consultarDetalhes(vaga.titulo, tipos));
  if (selecionadas.length > 30)
    throw new Error('A Inmetrics excedeu 30 consultas de detalhes; divida a coleta em etapas.');
  for (const vaga of selecionadas) {
    // Antes de aproveitar os detalhes, conferimos se eles pertencem ao anúncio esperado.
    const item = registro(dadosDaPagina(await obterPagina(vaga.url))['job']);
    if (
      String(item['id']) !== vaga.idExterno ||
      item['status'] !== 'published' ||
      registro(item['company'])['subdomain'] !== 'inmetrics' ||
      !texto(item['name'])
    ) {
      throw new Error('A vaga da Inmetrics mudou ou foi encerrada durante a consulta.');
    }
    vaga.titulo = texto(item['name']);
    vaga.localidade = localidade(item['workplaceType'], {
      city: item['addressCity'],
      state: item['addressState'],
      country: item['addressCountry'],
    });
    vaga.descricao = [
      item['responsibilities'],
      item['prerequisites'],
      item['relevantExperiences'],
      item['description'],
    ]
      .map(texto)
      .filter(Boolean)
      .join(' · ')
      .slice(0, 3000);
    // Uma data reconhecida pode ser armazenada em formato padronizado.
    const publicada = texto(item['publishedAt']);
    if (Number.isFinite(Date.parse(publicada)))
      vaga.publicadaEm = new Date(publicada).toISOString();
  }
  return vagas;
}
