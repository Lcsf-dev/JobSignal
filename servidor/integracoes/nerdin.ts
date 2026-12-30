import { consultarDetalhes, type VagaColetada } from '../classificacao/classificador.ts';
import {
  identificarCaracteristicas,
  normalizar,
  perfilInicial,
  type Perfil,
} from '../classificacao/perfil.ts';
import { obterTexto } from '../coleta/consultas.ts';
import {
  normalizarLink,
  textoDaPagina,
  valorDaClasse,
  valoresAtributo,
} from '../coleta/leitura-html.ts';
import { tiposPermitidos } from '../ambiente.ts';
import { dataPublicada, texto } from './comum.ts';

const iniciais = ['estagio', 'trainee', 'junior', 'analista_junior'];
const paginaInicial = '/vagas-estagio-junior.php';
const modelos = /^(home office|remot[oa]|h[ií]brid[oa]|presencial)$/i;
const limiteDetalhes = 30;
const nomes = new Map([
  ['estagio', 'Estágio'],
  ['trainee', 'Trainee'],
  ['junior', 'Júnior'],
  ['jr', 'Júnior'],
  ['pleno', 'Pleno'],
  ['senior', 'Sênior'],
]);

export interface ContextoNerdin {
  perfil: Perfil;
  anteriores: Map<string, number>;
}

// O classificador usa o título. Só acrescentamos um nível explícito quando o título não tem um.
function tituloComNivel(titulo: string, categorias: string) {
  if (consultarDetalhes(titulo, tiposPermitidos)) return titulo;
  const encontrados = categorias
    .split(/[•/|]/)
    .map((parte) => nomes.get(normalizar(parte).trim()))
    .filter(Boolean);
  return encontrados.length === 1 ? titulo + ' - ' + encontrados[0] : titulo;
}

export function extrairVagasNerdin(html: string, empresa: string, base: string): VagaColetada[] {
  const inicios = [
    ...html.matchAll(/<div\b(?=[^>]*class=["'][^"']*\bvaga-card\b)(?=[^>]*data-href=)[^>]*>/gi),
  ];
  if (!inicios.length) {
    if (/nenhuma vaga encontrada/i.test(textoDaPagina(html))) return [];
    throw new Error('Listagem da Nerdin não encontrada no formato esperado.');
  }
  if (inicios.length > 100) throw new Error('Listagem da Nerdin excedeu 100 anúncios.');
  const vagas: VagaColetada[] = [];
  for (const [indice, inicio] of inicios.entries()) {
    const href = valoresAtributo(inicio[0], 'data-href');
    const url = href && normalizarLink(href, base);
    // Somente páginas individuais da Nerdin podem gerar uma segunda consulta.
    if (!url) continue;
    const endereco = new URL(url);
    const id = endereco.pathname.match(/^\/vaga_emprego\/[^/]+-(\d+)\.php$/i)?.[1];
    if (!id || !['www.nerdin.com.br', 'nerdin.com.br'].includes(endereco.hostname)) continue;

    // Ícones e o selo Nova ficam dentro do título. O rodapé da página não pertence à última vaga.
    const bloco = html
      .slice(inicio.index! + inicio[0].length, inicios[indice + 1]?.index ?? inicio.index! + 12000)
      .split(/<div\b[^>]*\bvaga-card-actions\b|<nav\b|<footer\b/i, 1)[0]
      .replace(/<i\b[^>]*>[\s\S]*?<\/i>/gi, '')
      .replace(/<span\b[^>]*\bvaga-nova-badge\b[^>]*>[\s\S]*?<\/span>/gi, '');
    const titulo = valorDaClasse(bloco, 'vaga-titulo');
    if (!titulo) continue;
    const resumo = valorDaClasse(bloco, 'vaga-resumo-linha');
    const local = valorDaClasse(bloco, 'vaga-local-linha');
    const modalidade = resumo
      .split('•')
      .map((s) => s.trim())
      .find((s) => modelos.test(s));
    const area = valorDaClasse(bloco, 'vaga-meta-extra').split('•')[0].trim();
    const tags = bloco.match(/<div\b[^>]*class=["']vaga-hashtags["'][^>]*>([\s\S]*?)<\/div>/i)?.[1];
    vagas.push({
      idExterno: id,
      titulo: tituloComNivel(titulo, resumo),
      empresa: valorDaClasse(bloco, 'vaga-empresa-nome') || empresa,
      url: endereco.origin + endereco.pathname,
      localidade: [...new Set([modalidade, local].filter(Boolean))].join(' · '),
      descricao: [area, resumo, texto(tags)].filter(Boolean).join(' · ').slice(0, 3000),
    });
  }
  if (!vagas.length) throw new Error('Nenhum cartão válido na listagem da Nerdin.');
  return vagas;
}

// Usamos apenas o JobPosting do anúncio solicitado, sem aproveitar dados das vagas relacionadas.
function completarVaga(vaga: VagaColetada, html: string) {
  for (const trecho of html.matchAll(
    /<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi,
  )) {
    let item;
    try {
      item = JSON.parse(trecho[1]);
    } catch {
      continue;
    }
    if (item?.['@type'] !== 'JobPosting' || String(item.identifier?.value) !== vaga.idExterno)
      continue;
    const categoria = texto(item.occupationalCategory);
    const endereco = item.jobLocation?.address;
    const pais = texto(item.applicantLocationRequirements?.name) || texto(endereco?.addressCountry);
    const brasil = /^(br|brasil|brazil)$/i.test(pais);
    const uf = texto(endereco?.addressRegion);
    const cidade = texto(endereco?.addressLocality);
    const destaques = [
      ...html.matchAll(
        /<span\b[^>]*class=["']vaga-destaque-item["'][^>]*>\s*(?:<i\b[^>]*>[\s\S]*?<\/i>\s*)?<span>([^<]+)<\/span>/gi,
      ),
    ];
    const modelo = destaques.map((m) => texto(m[1])).find((s) => modelos.test(s));
    const modalidade = modelo || (item.jobLocationType === 'TELECOMMUTE' ? 'Remoto' : '');
    const locais = [
      modalidade,
      ...vaga.localidade.split(/\s*[·•]\s*/),
      cidade,
      uf === 'HO' ? '' : uf,
      brasil ? 'Brasil' : pais,
    ];
    const localidade = [...new Set(locais.filter(Boolean))].join(' · ');
    const data = texto(item.datePosted);
    // A Nerdin informa a data de publicação sem fuso. O horário do cartão pode ser de atualização.
    vaga.publicadaEm = dataPublicada(
      /^\d{4}-\d\d-\d\d$/.test(data)
        ? data + 'T00:00:00-03:00'
        : /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d$/.test(data)
          ? data + '-03:00'
          : data,
    );
    vaga.titulo = tituloComNivel(vaga.titulo, categoria);
    vaga.localidade = localidade;
    vaga.descricao = [categoria, vaga.descricao, texto(item.description)]
      .filter(Boolean)
      .join(' · ')
      .slice(0, 3000);
    return true;
  }
  return false;
}

export async function coletarNerdin(
  empresa: string,
  base: string,
  tipos = iniciais,
  contexto?: ContextoNerdin,
) {
  const { perfil = perfilInicial, anteriores = new Map<string, number>() } = contexto ?? {};
  const origem = new URL(base);
  const vagas = new Map<string, VagaColetada>();
  const candidatasSemNivel = new Set<string>();
  let parcial = false;
  // Preservamos buscas personalizadas. No cadastro padrão, complementamos a lista geral com os níveis iniciais.
  const geral = origem.pathname === '/vagas.php' && !origem.search;
  const listas = [
    { url: origem, limite: geral && tipos.some((tipo) => iniciais.includes(tipo)) ? 3 : 10 },
  ];
  if (geral && tipos.some((tipo) => ['estagio', 'junior', 'analista_junior'].includes(tipo)))
    listas.push({ url: new URL(paginaInicial, origem), limite: 7 });
  if (geral && tipos.includes('trainee')) {
    // A Nerdin usa a opção 6 para trainee e só aplica o filtro em formato de lista.
    const trainee = new URL(origem);
    trainee.searchParams.append('filtro_nivel[]', '6');
    listas.push({ url: trainee, limite: 2 });
  }

  for (const { url, limite } of listas) {
    const primeira = Number(url.searchParams.get('pagina')) || 1;
    const vistos = new Set<string>();
    for (let pagina = 0; pagina < limite; pagina++) {
      if (pagina) url.searchParams.set('pagina', String(primeira + pagina));
      try {
        const html = await obterTexto(url.href, 'html');
        const lote = extrairVagasNerdin(html, empresa, url.href);
        const antes = vistos.size;
        for (const vaga of lote) {
          vistos.add(vaga.idExterno);
          if (!vagas.has(vaga.idExterno)) vagas.set(vaga.idExterno, vaga);
          // A seção é uma pista para abrir a vaga. A categoria individual precisa confirmar o nível.
          if (
            (url.pathname === paginaInicial || url.searchParams.get('filtro_nivel[]') === '6') &&
            !consultarDetalhes(vaga.titulo, tiposPermitidos)
          )
            candidatasSemNivel.add(vaga.idExterno);
        }
        const faixa = html.match(/Mostrando vagas\s+(\d+)\s*[–-]\s*(\d+)\s+de\s+(\d+)/i);
        if (!faixa || Number(faixa[2]) >= Number(faixa[3])) break;
        if (vistos.size === antes || pagina + 1 === limite) {
          parcial = true;
          break;
        }
      } catch (erro) {
        if (url === origem && !pagina) throw erro;
        parcial = true;
        break;
      }
    }
  }
  // Os resumos continuam disponíveis. A cota de detalhes prioriza a modalidade do perfil.
  const lista = [...vagas.values()];
  const selecionadas = lista.filter(
    (v) => consultarDetalhes(v.titulo, tipos) || candidatasSemNivel.has(v.idExterno),
  );
  const preferidas: VagaColetada[] = [];
  const indefinidas: VagaColetada[] = [];
  for (const vaga of selecionadas) {
    const { modalidade } = identificarCaracteristicas(vaga);
    if (!modalidade) indefinidas.push(vaga);
    else if (perfil.modalidades.includes(modalidade)) preferidas.push(vaga);
  }
  // Primeiro as vagas ainda sem detalhes. Entre as já consultadas, renovamos as mais antigas.
  const detalhes = [...preferidas, ...indefinidas].sort(
    (a, b) => (anteriores.get(a.idExterno) ?? -1) - (anteriores.get(b.idExterno) ?? -1),
  );
  const preservar = new Set(
    detalhes.filter((v) => anteriores.has(v.idExterno)).map((v) => v.idExterno),
  );
  if (detalhes.length > limiteDetalhes) parcial = true;
  for (const vaga of detalhes.slice(0, limiteDetalhes)) {
    try {
      if (completarVaga(vaga, await obterTexto(vaga.url, 'html'))) preservar.delete(vaga.idExterno);
      else parcial = true;
    } catch (erro) {
      // Uma vaga removida entre a listagem e o detalhe não invalida as demais.
      parcial = true;
      if (erro instanceof Error && erro.message.includes('HTTP 429')) break;
    }
  }
  // Não sobrescrever uma classificação completa com um cartão que omite país e modalidade.
  return Object.assign(
    lista.filter((v) => !preservar.has(v.idExterno)),
    { parcial, preservadas: preservar.size },
  );
}
