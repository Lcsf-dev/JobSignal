// A página pública contém uma lista em JSON. Conferimos o total antes de consultar detalhes dos níveis selecionados.
import type { VagaColetada } from '../classificacao/classificador.ts';
import { textoDaPagina } from '../coleta/leitura-html.ts';
import { consultarDetalhes, tituloDeTi } from '../classificacao/classificador.ts';
import { obterTexto } from '../coleta/consultas.ts';
import { modalidadeInformada, registro, texto, complementarVaga, type Registro } from './comum.ts';

const quadrosTi = ['asaas', 'carreirasomie', 'gaudium'];
const contratos = new Map([
  ['vacancy_type_effective', 'Efetivo'],
  ['vacancy_type_internship', 'Estágio'],
  ['vacancy_type_intern', 'Estágio'],
  ['vacancy_type_trainee', 'Trainee'],
  ['vacancy_type_apprentice', 'Aprendiz'],
  ['vacancy_type_temporary', 'Temporário'],
]);

// Lemos os dados incorporados ao HTML e conferimos se o subdomínio corresponde à empresa esperada na Gupy.
function dadosDaPagina(html: string, subdominio: string): Registro {
  const script = html.match(/<script\b[^>]*id=["']__NEXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/i);
  if (!script) throw new Error('Dados públicos da Gupy não encontrados.');
  const dados = registro(registro(registro(JSON.parse(script[1]))['props'])['pageProps']);
  if (dados['subdomain'] !== subdominio)
    throw new Error('A página não pertence à empresa esperada na Gupy.');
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
export function extrairListagemEmpresaGupy(
  html: string,
  empresa: string,
  subdominio: string,
): VagaColetada[] {
  return lerAnuncios(dadosDaPagina(html, subdominio), html, empresa, subdominio);
}

function lerAnuncios(
  dados: Registro,
  html: string,
  empresa: string,
  subdominio: string,
): VagaColetada[] {
  const base = 'https://' + subdominio + '.gupy.io/';
  if (!Array.isArray(dados['jobs'])) throw new Error('Listagem da Gupy em formato inesperado.');
  const itens = dados['jobs'];
  if (itens.length > 500) throw new Error('A Gupy excedeu 500 anúncios.');
  // A paginação visual é feita no navegador; o HTML contém a lista completa.
  // A quantidade e a página informadas ajudam a detectar uma lista incompleta.
  const pagina = textoDaPagina(html);
  const total = pagina.match(/\b(\d+)\s+(?:vagas? encontradas?|jobs? found)\b/i);
  if (
    total
      ? Number(total[1]) !== itens.length
      : itens.length > 0 || !/não há vagas|nenhuma vaga|no jobs/i.test(pagina)
  ) {
    throw new Error('A listagem da Gupy está incompleta ou sem confirmação do total.');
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
      throw new Error('Anúncio da Gupy inválido ou repetido.');
    }
    identificadores.add(String(id));
    const trabalho = registro(item['workplace']);
    const vaga = {
      idExterno: String(id),
      titulo,
      empresa,
      url: `${base}jobs/${id}`,
      localidade: localidade(trabalho['workplaceType'], registro(trabalho['address'])),
      descricao: texto(item['department']),
    };
    return quadrosTi.includes(subdominio)
      ? complementarVaga(vaga, { contratacao: contratos.get(texto(item['type'])) })
      : vaga;
  });
}

// Na segunda etapa, abrimos as vagas cujo nível corresponde ao perfil.
export async function coletarEmpresaGupy(
  empresa: string,
  subdominio: string,
  tipos?: string[],
): Promise<VagaColetada[]> {
  if (!/^[a-z0-9-]{1,63}$/.test(subdominio)) throw new Error('Empresa Gupy inválida.');
  const base = 'https://' + subdominio + '.gupy.io/';
  const html = await obterPagina(base);
  const dados = dadosDaPagina(html, subdominio);
  const vagas = lerAnuncios(dados, html, empresa, subdominio);
  // Algumas empresas usam uma marca pública diferente do domínio interno da Gupy.
  // Nesses casos, a listagem e o detalhe devem ter o mesmo identificador da empresa.
  const empresaId = dados['careerPage'] && registro(dados['careerPage'])['companyId'];
  const selecionadas = vagas.filter(
    (vaga) =>
      consultarDetalhes(vaga.titulo, tipos) ||
      consultarDetalhes(vaga.detalhes?.contratacao ?? '', tipos),
  );
  if (quadrosTi.includes(subdominio))
    selecionadas.push(...vagas.filter((v) => !selecionadas.includes(v) && tituloDeTi(v.titulo)));
  // Mesmo em um quadro grande, todos os resumos passam pelos filtros. Só os detalhes
  // exigem novas chamadas. Limitamos esse complemento para respeitar a cota do Worker.
  for (const vaga of selecionadas.slice(0, 30)) {
    // Antes de aproveitar os detalhes, conferimos se eles pertencem ao anúncio esperado.
    const item = registro(dadosDaPagina(await obterPagina(vaga.url), subdominio)['job']);
    const proprietaria = registro(item['company']);
    const mesmaEmpresa =
      Number.isSafeInteger(empresaId) && Number(empresaId) > 0
        ? proprietaria['id'] === empresaId
        : proprietaria['subdomain'] === subdominio;
    if (
      String(item['id']) !== vaga.idExterno ||
      item['status'] !== 'published' ||
      !mesmaEmpresa ||
      !texto(item['name'])
    ) {
      throw new Error('A vaga da Gupy mudou ou foi encerrada durante a consulta.');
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
      .slice(0, vaga.detalhes ? 12000 : 3000);
    if (vaga.detalhes) {
      const habilidades = item['skills'];
      complementarVaga(vaga, {
        contratacao: contratos.get(texto(item['jobType'])) ?? vaga.detalhes.contratacao,
        requisitos: texto(item['prerequisites']),
        tecnologias: Array.isArray(habilidades)
          ? habilidades
              .map((h) => texto(h?.name ?? h))
              .filter(Boolean)
              .join(', ')
          : undefined,
        inscricoesAte: texto(item['registerEndDate']),
      });
    }
    // Uma data reconhecida pode ser armazenada em formato padronizado.
    const publicada = texto(item['publishedAt']);
    if (Number.isFinite(Date.parse(publicada)))
      vaga.publicadaEm = new Date(publicada).toISOString();
  }
  return vagas;
}
