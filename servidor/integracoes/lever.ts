import type { VagaColetada } from '../classificacao/classificador.ts';
import { textoPlano, obterJson } from '../coleta/consultas.ts';
// A CI&T também publica suas vagas na Lever. Verificamos todas as páginas antes de gravar.
// Cada empresa da Lever fornece campos de localização, modalidade e link da oportunidade.
function interpretarVagaLever(item: Record<string, unknown>, empresa: string): VagaColetada | null {
  if (typeof item['id'] !== 'string' || typeof item['text'] !== 'string') return null;
  const url = String(item['hostedUrl'] ?? item['applyUrl'] ?? '');
  if (!url.startsWith('https://')) return null;
  const categorias =
    item['categories'] && typeof item['categories'] === 'object'
      ? (item['categories'] as Record<string, unknown>)
      : {};
  // A modalidade do portal é convertida para um texto que acompanha os dados da vaga.
  const modalidade = String(item['workplaceType'] ?? '').toLowerCase();
  const modalidadeExibida =
    modalidade === 'remote'
      ? 'Remoto'
      : modalidade === 'hybrid'
        ? 'Híbrido'
        : modalidade === 'onsite' || modalidade === 'on-site'
          ? 'Presencial'
          : '';
  // A oportunidade pode ter mais de um local de trabalho.
  const locais = Array.isArray(categorias['allLocations'])
    ? categorias['allLocations'].filter((local): local is string => typeof local === 'string')
    : [];
  const localPrincipal = String(categorias['location'] ?? '');
  const localidade = [
    ...new Set([modalidadeExibida, localPrincipal, ...locais].filter(Boolean)),
  ].join(' · ');
  return {
    idExterno: item['id'],
    titulo: item['text'],
    ...(typeof item['createdAt'] === 'number' &&
    Number.isFinite(new Date(item['createdAt']).getTime())
      ? { publicadaEm: new Date(item['createdAt']).toISOString() }
      : {}),
    empresa,
    url,
    localidade,
    descricao: textoPlano(item['descriptionPlain'] ?? item['description'] ?? ''),
  };
}

// A consulta reúne os lotes de anúncios da empresa até alcançar o fim da listagem.
export async function coletarVagasLever(
  identificador: string,
  empresa: string,
): Promise<VagaColetada[]> {
  const [regiao, nome] = identificador.startsWith('eu:')
    ? ['eu', identificador.slice(3)]
    : ['', identificador];
  const dominio = regiao === 'eu' ? 'api.eu.lever.co' : 'api.lever.co';
  const vagas: VagaColetada[] = [];
  const limitePagina = 20;
  const maximoPaginas = 15;
  // A posição inicial muda a cada pedido para obter outro conjunto de vagas.
  for (let pagina = 0; pagina < maximoPaginas; pagina++) {
    const url = new URL(`https://${dominio}/v0/postings/${nome}`);
    url.searchParams.set('mode', 'json');
    url.searchParams.set('limit', String(limitePagina));
    url.searchParams.set('skip', String(pagina * limitePagina));
    const dados = await obterJson(url.toString());
    if (!Array.isArray(dados)) throw new Error('Formato inesperado da API Lever.');
    vagas.push(
      ...dados
        .map((item) => interpretarVagaLever(item as Record<string, unknown>, empresa))
        .filter((vaga): vaga is VagaColetada => vaga !== null),
    );
    // Comparamos os identificadores para detectar páginas repetidas.
    if (
      vagas.length !== pagina * limitePagina + dados.length ||
      new Set(vagas.map((v) => v.idExterno)).size !== vagas.length
    )
      throw Error('A listagem Lever contém dados incompletos ou repetidos.');
    if (dados.length < limitePagina) return vagas;
  }
  // Uma verificação adicional evita aceitar uma coleta cortada pelo limite de páginas.
  const ultimaPagina = new URL(`https://${dominio}/v0/postings/${nome}`);
  ultimaPagina.searchParams.set('mode', 'json');
  ultimaPagina.searchParams.set('limit', '1');
  ultimaPagina.searchParams.set('skip', String(maximoPaginas * limitePagina));
  const restante = await obterJson(ultimaPagina.toString());
  if (Array.isArray(restante) && restante.length === 0) return vagas;
  throw new Error('A listagem Lever excedeu 300 vagas; a consulta foi interrompida com segurança.');
}
