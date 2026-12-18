// O perfil descreve o que deve gerar um alerta. A pesquisa na tela é independente.
export interface Perfil {
  modalidades: string[];
  noturnas: boolean;
  estados: string[];
}
export const perfilInicial: Perfil = { modalidades: ['remoto'], noturnas: false, estados: [] };
const estados: Record<string, string> = {
  AC: 'acre',
  AL: 'alagoas',
  AP: 'amapa',
  AM: 'amazonas',
  BA: 'bahia',
  CE: 'ceara',
  DF: 'distrito federal',
  ES: 'espirito santo',
  GO: 'goias',
  MA: 'maranhao',
  MT: 'mato grosso',
  MS: 'mato grosso do sul',
  MG: 'minas gerais',
  PA: 'para',
  PB: 'paraiba',
  PR: 'parana',
  PE: 'pernambuco',
  PI: 'piaui',
  RJ: 'rio de janeiro',
  RN: 'rio grande do norte',
  RS: 'rio grande do sul',
  RO: 'rondonia',
  RR: 'roraima',
  SC: 'santa catarina',
  SP: 'sao paulo',
  SE: 'sergipe',
  TO: 'tocantins',
};
const padroesUF = Object.entries(estados).map(([uf, nome]) => ({
  uf,
  sigla: new RegExp('\\b' + uf + '\\b'),
  nome:
    uf === 'PA'
      ? /\bpará(?!\p{L})/iu
      : new RegExp('\\b' + nome + (uf === 'MT' ? '(?! do sul)' : '') + '\\b'),
}));
export function perfilValido(valor: unknown): valor is Perfil {
  const perfil = valor as Perfil;
  return (
    !!perfil &&
    Array.isArray(perfil.modalidades) &&
    perfil.modalidades.length > 0 &&
    perfil.modalidades.every((item) => ['remoto', 'hibrido', 'presencial'].includes(item)) &&
    typeof perfil.noturnas === 'boolean' &&
    Array.isArray(perfil.estados) &&
    perfil.estados.every((uf) => typeof uf === 'string' && Object.hasOwn(estados, uf))
  );
}
export function normalizar(valor: string) {
  return valor
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}
export function identificarCaracteristicas(vaga: {
  titulo: string;
  localidade: string;
  descricao: string;
}) {
  const local = normalizar(vaga.localidade);
  const ufDeclarada =
    vaga.descricao.match(
      /\b(?:estado|uf|localidade|local de trabalho)\s*[:\-]\s*([^.;\n]{1,50})/i,
    )?.[1] ?? '';
  const campoLocal = vaga.localidade + ' ' + ufDeclarada;
  // Só consideramos uma vaga noturna quando existe evidência explícita no anúncio.
  const texto = normalizar(
    vaga.titulo + ' ' + vaga.localidade + ' ' + vaga.descricao.slice(0, 3000),
  );
  const principal = normalizar(vaga.titulo + ' ' + vaga.localidade);
  const declarado =
    texto.match(
      /\b(?:trabalho|modalidade|regime|modelo|atuacao|vaga) (?:100% )?(presencial|hibrid[ao]|hybrid)\b/,
    )?.[1] ?? '';
  const modalidadeInformada = principal + ' ' + declarado;
  const negaRemoto =
    /\b(nao (?:oferecemos |aceitamos |permite |ha |e |sera |temos |possui )?(?:trabalho |modelo |regime )?(?:remot[oa]|home office)|sem (?:possibilidade de )?(?:trabalho )?(?:remoto|home office))\b/.test(
      texto,
    );
  const modalidade = /\b(hibrid[oa]|hybrid)\b/.test(modalidadeInformada)
    ? 'hibrido'
    : /\b(presencial|on[ -]?site)\b/.test(modalidadeInformada)
      ? 'presencial'
      : !negaRemoto && /\b(remot[oa]|remote|home office|work from home|teletrabalho)\b/.test(texto)
        ? 'remoto'
        : null;
  const noturna =
    /\b(noturn[ao]|madrugada|night shift|overnight|plantao noturno|turno da noite|periodo da noite)\b/.test(
      texto,
    ) && !/\b(sem|nao ha|nao exige) (?:turno |trabalho |escala )?noturn[oa]\b/.test(texto);
  // Siglas como "SE" também são palavras. Exigimos letras maiúsculas no campo original.
  const ufs = padroesUF
    .filter(
      (item) =>
        item.sigla.test(campoLocal) ||
        item.nome.test(item.uf === 'PA' ? campoLocal : local + ' ' + normalizar(ufDeclarada)),
    )
    .map((item) => item.uf);
  return { modalidade, negaRemoto, noturna, ufs };
}
