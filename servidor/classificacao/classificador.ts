// Incompatibilidades explícitas descartam a vaga. Evidências ausentes são acumuladas para explicar a pendência.
import { identificarCaracteristicas, normalizar, perfilInicial, type Perfil } from './perfil.ts';
// Estes códigos conectam as opções do perfil aos níveis reconhecidos no título.
export type TipoVaga =
  'estagio' | 'trainee' | 'junior' | 'analista_junior' | 'pleno' | 'senior' | 'lider_tecnico';
export type Classificacao = 'elegivel' | 'pendente' | 'descartada';
export type MarcadorAfirmativo = 'pcd' | 'mulheres';

// Cada opção controla a inclusão de um grupo de vagas afirmativas.
export interface FiltrosAfirmativos {
  incluirPcd: boolean;
  incluirMulheres: boolean;
}

// Cada integração converte os dados específicos do site para este formato comum.
export interface VagaColetada {
  idExterno: string;
  titulo: string;
  empresa: string;
  url: string;
  localidade: string;
  descricao: string;
  publicadaEm?: string;
  detalhes?: {
    requisitos?: string;
    tecnologias?: string;
    contratacao?: string;
    remuneracao?: string;
    inscricoesAte?: string;
  };
}

// A decisão acompanha a justificativa que o cartão pode mostrar ao usuário.
export interface ResultadoClassificacao {
  classificacao: Classificacao;
  tipo: TipoVaga | null;
  motivo: string;
  marcadores: MarcadorAfirmativo[];
}

// Usar o mesmo nível para coletar detalhes e classificar evita perder cargos novos.
// Se um anúncio oferece vários níveis, preferimos o que está habilitado no perfil.
function nivel(titulo: string, tipos: string[]): TipoVaga | null {
  if (/\b(tech(?:nical)?[ -]?(lead(?:er)?|lider)|lider(?:anca)? tecnic[oa])\b/.test(titulo))
    return 'lider_tecnico';
  if (/\b(estagio|estagiari[oa]s?|interns?|internships?)\b/.test(titulo)) return 'estagio';
  if (/\btrainee\b/.test(titulo)) return 'trainee';
  const niveis: TipoVaga[] = [];
  if (/\b(junior|jr)\b/.test(titulo))
    niveis.push(/\b(analista|analyst)\b/.test(titulo) ? 'analista_junior' : 'junior');
  if (/\b(senior|sr)\b/.test(titulo)) niveis.push('senior');
  if (/\b(pleno|plena|pl|mid(?:[ -]level)?)\b/.test(titulo)) niveis.push('pleno');
  // O primeiro nível permite explicar o descarte se nenhum estiver selecionado.
  return niveis.find((item) => tipos.includes(item)) ?? niveis[0] ?? null;
}
// Quando um portal separa lista e detalhes, o título ajuda a decidir quais páginas vale a pena abrir.
export function consultarDetalhes(
  titulo: string,
  tipos = ['estagio', 'trainee', 'junior', 'analista_junior'],
) {
  const tipo = nivel(normalizar(titulo), tipos);
  return tipo !== null && tipos.includes(tipo);
}
// Estes padrões procuram sinais da área de tecnologia e restrições geográficas no texto.
const areaTi =
  /\b(ti|it (?:intern(?:ship)?|trainee|analyst|support)|(?:intern(?:ship)?|trainee) in it|information technology|technology|developer|programmer|systems? analyst|tech|techlead|technical lead|lider(?:anca)? tecnic[oa]|tecnic[oa] de sistemas|tecnologia|software|desenvolv\w*|programador\w*|programacao|frontend|front.end|backend|back.end|fullstack|full.stack|dados|data|bi|qa|testes?|suporte tecnico|infraestrutura|redes|seguranca da informacao|cyber|cloud|devops|sistemas|informatica|engenharia de software)\b/;
const brasil = /\b(brasil|brazil|br)\b/;
// Nos quadros corporativos, a apresentação da empresa costuma mencionar software até em cargos de vendas.
const foraDeTi =
  /\b(redes sociais|desenvolvimento de negocios|recursos humanos|juridic\w*|legal intern|tesouraria|recrutamento|banco de talentos|talent pool|manutencao de equipamentos|hardware support)\b/;
const redes = /\b(redes|network(?:ing)? (?:analyst|engineer|administrator|technician|support))\b/;
const cargosTecnicos =
  /\b(programmer|test (?:engineer|analyst|automation)|automation engineer|technical support|(?:application|systems?) (?:support|analyst)|business intelligence|it (?:internship|trainee)|(?:trainee|internship|intern) in it|technology (?:intern(?:ship)?|trainee)|(?:estagio|trainee) (?:em|de) (?:desenvolvimento|testes)(?=$| [|(-]))\b/;
const suporteFisico =
  /\b(?:suporte|support|manutencao|reparo|montagem|help desk|field service|problemas relacionados a)\b.{0,48}\b(?:hardware|computadores|impressoras|notebooks|perifericos)\b|\bhardware support\b/;
const desenvolvimento =
  /\b(software|programa(?:dor\w*|cao)|developer|desenvolvedor\w*|desenvolvimento (?:web|mobile|de (?:sistemas|aplicativos|apps|solucoes|integracoes|plataformas))|front[ -]?end|back[ -]?end|full[ -]?stack|mobile|qa|testes? de software|analista de testes|quality assurance|sistemas|erp|implantacao|sustentacao|automacao)\b/;
const dadosIa =
  /\b(dados|data (?:engineer\w*|scien\w*|analy\w*|architect\w*|annotation)|analytics engineer\w*|bi|dba|machine learning|inteligencia artificial|ai(?:\/ml)? (?:core|agents|builder|product|engineer|automation|tools|security)|engenh\w* de ia)\b/;
const infraestrutura =
  /\b(suporte tecnico|infra e suporte|infraestrutura|infrastructure|devops|sre|site reliability|ciberseguranca|cybersecurity|cloud|seguranca da informacao|information security|secops|endpoint engineering|technology risk|tecnologia|ti|informatica|tech lead(?:er)?|(?:salesforce|platform|security) engineer\w*|engineering (?:director|manager)|it (?:support|engineer|intern|analyst)|information technology)\b/;

export function tituloDeTi(valor: string): boolean {
  const titulo = normalizar(valor);
  return (
    !foraDeTi.test(titulo) &&
    !suporteFisico.test(titulo) &&
    [desenvolvimento, dadosIa, infraestrutura, redes, cargosTecnicos].some((padrao) =>
      padrao.test(titulo),
    )
  );
}
const restricaoExterior =
  /\b(only in|only for|residents? of|somente residentes?|apenas residentes?)\b.{0,50}\b(portugal|usa|united states|europe|europa|canada|uk|reino unido)\b/;

// A regra combina a vaga coletada, as preferências escolhidas e as características extraídas.
export function classificar(
  vaga: VagaColetada,
  tiposAtivos: TipoVaga[],
  filtrosAfirmativos: FiltrosAfirmativos = { incluirPcd: false, incluirMulheres: true },
  perfil: Perfil = perfilInicial,
  caracteristicas = identificarCaracteristicas(vaga),
): ResultadoClassificacao {
  // A normalização reduz diferenças de maiúsculas e acentos entre anúncios.
  const titulo = normalizar(vaga.titulo);
  const texto = normalizar(`${vaga.titulo} ${vaga.localidade} ${vaga.descricao.slice(0, 3000)}`);
  // Guardamos as dúvidas para explicar por que a vaga ficou pendente.
  const motivosPendentes: string[] = [];
  const marcadores: MarcadorAfirmativo[] = [];

  // Procuramos indicações de vagas afirmativas antes de aplicar as preferências de inclusão.
  const padraoAfirmativoPcd =
    /\b(exclusiv[oa]s?|afirmativ[oa]s?|reservad[oa]s?)\b.{0,55}\b(pcd|pessoas? com deficiencia|pessoas? deficientes?)\b|\b(pcd|pessoas? com deficiencia|pessoas? deficientes?)\b.{0,55}\b(exclusiv[oa]s?|afirmativ[oa]s?|reservad[oa]s?)\b/;
  const padraoAfirmativoMulheres =
    /\b(vaga|oportunidade)\b.{0,35}\b(afirmativ[oa]|exclusiv[oa]|reservad[oa])\b.{0,35}\b(mulheres?|women)\b|\b(mulheres?|women)\b.{0,35}\b(vaga|oportunidade)\b.{0,35}\b(afirmativ[oa]|exclusiv[oa]|reservad[oa])\b/;
  if (padraoAfirmativoPcd.test(texto)) marcadores.push('pcd');
  if (padraoAfirmativoMulheres.test(texto)) marcadores.push('mulheres');
  if (marcadores.includes('pcd') && !filtrosAfirmativos.incluirPcd) {
    return {
      classificacao: 'descartada',
      tipo: null,
      motivo: 'Vaga afirmativa para PcD; desativada nos filtros.',
      marcadores,
    };
  }
  if (marcadores.includes('mulheres') && !filtrosAfirmativos.incluirMulheres) {
    return {
      classificacao: 'descartada',
      tipo: null,
      motivo: 'Vaga afirmativa para mulheres; desativada nos filtros.',
      marcadores,
    };
  }
  // O título fornece o nível. Os outros dados ajudam a avaliar forma de trabalho e localização.
  const tipo =
    nivel(titulo, tiposAtivos) ?? nivel(normalizar(vaga.detalhes?.contratacao ?? ''), tiposAtivos);
  const { modalidade, negaRemoto, noturna, ufs } = caracteristicas;
  if (vaga.detalhes) {
    if (
      foraDeTi.test(titulo) ||
      (/\b(vendas|fiscal|cobranca|marketing|customer success|comercial)\b/.test(titulo) &&
        !tituloDeTi(titulo)) ||
      suporteFisico.test(titulo) ||
      (/\b(suporte|support|tecnico|help desk|field service)\b/.test(titulo) &&
        suporteFisico.test(normalizar(vaga.descricao)))
    ) {
      return {
        classificacao: 'descartada',
        tipo,
        motivo: 'Cargo fora do perfil de TI ou suporte de hardware.',
        marcadores,
      };
    }
    if (redes.test(titulo) && modalidade && modalidade !== 'remoto')
      return {
        classificacao: 'descartada',
        tipo,
        motivo: 'Vagas de redes devem ser remotas.',
        marcadores,
      };
    if (modalidade === 'presencial' && ufs.length && !ufs.includes('RJ'))
      return {
        classificacao: 'descartada',
        tipo,
        motivo: 'Trabalho local fora do Rio de Janeiro.',
        marcadores,
      };
    if (modalidade === 'presencial' && !ufs.length && !perfil.estados.length)
      motivosPendentes.push('Estado não confirmado para trabalho no RJ.');
  }
  // Uma modalidade explícita fora do perfil é motivo para descartar a vaga.
  if (modalidade && !perfil.modalidades.includes(modalidade)) {
    const nome =
      modalidade === 'hibrido' ? 'Híbrido' : modalidade === 'presencial' ? 'Presencial' : 'Remoto';
    const regra =
      perfil.modalidades.join() === 'remoto'
        ? 'O perfil aceita somente vagas 100% remotas no Brasil.'
        : 'Modalidade desativada no perfil.';
    return {
      classificacao: 'descartada',
      tipo,
      motivo: nome + ' · ' + vaga.localidade + '. ' + regra,
      marcadores,
    };
  }
  // Uma frase negando o trabalho remoto precisa ser reconhecida antes de tratar a modalidade como desconhecida.
  if (!modalidade && negaRemoto && perfil.modalidades.join() === 'remoto')
    return {
      classificacao: 'descartada',
      tipo,
      motivo: 'O anúncio exclui trabalho remoto.',
      marcadores,
    };
  // A falta de informação pode exigir revisão, especialmente quando a pessoa pede turno noturno.
  if (!modalidade) motivosPendentes.push('Modalidade não confirmada.');
  if (perfil.noturnas && !noturna) motivosPendentes.push('Turno noturno não confirmado.');
  // O trabalho remoto abrange o Brasil. A lista de UFs limita apenas deslocamentos.
  // Só comparamos UFs quando há presença física e o usuário restringiu os estados.
  if (modalidade && modalidade !== 'remoto' && perfil.estados.length) {
    if (!ufs.length) motivosPendentes.push('Estado não informado.');
    else if (!ufs.some((uf) => perfil.estados.includes(uf)))
      return {
        classificacao: 'descartada',
        tipo,
        motivo: 'Localização fora da seleção de estados.',
        marcadores,
      };
  }
  // Mesmo uma oferta remota pode exigir residência fora do Brasil.
  if (restricaoExterior.test(texto)) {
    return {
      classificacao: 'descartada',
      tipo: null,
      motivo: 'Restrita a residentes de outro país.',
      marcadores,
    };
  }
  // O título pode indicar outra área de atuação apesar de termos técnicos na descrição.
  if (
    /\b(rh|recursos humanos|comercial|vendas|marketing|administrativ\w*|financeir\w*|estoque)\b/.test(
      titulo,
    ) &&
    !areaTi.test(titulo)
  ) {
    return {
      classificacao: 'descartada',
      tipo,
      motivo: 'Atividade fora da área de TI.',
      marcadores,
    };
  }
  // Um nível desconhecido gera dúvida. Um nível reconhecido fora das preferências permite descartar.
  if (!tipo) motivosPendentes.push('Nível não confirmado no título.');
  else if (!tiposAtivos.includes(tipo))
    return {
      classificacao: 'descartada',
      tipo,
      motivo: 'Tipo de vaga desativado nos filtros.',
      marcadores,
    };

  if (
    vaga.detalhes
      ? !tituloDeTi(titulo) && !tituloDeTi(vaga.detalhes.requisitos ?? '')
      : !areaTi.test(texto)
  )
    motivosPendentes.push('Área de TI não confirmada.');
  // Retiramos endereços da internet para que uma terminação de domínio não comprove a localização.
  const localizacao = (vaga.detalhes ? normalizar(vaga.localidade) : texto).replace(
    /(?:https?:\/\/|www\.)\S+|(?:[\w-]+\.)+br\b/g,
    ' ',
  );
  if (!brasil.test(localizacao) && !ufs.length) {
    motivosPendentes.push('Permissão para trabalhar residindo no Brasil não confirmada.');
  }

  // Chegamos aqui sem uma exclusão definitiva. As dúvidas restantes separam as pendentes das elegíveis.
  if (motivosPendentes.length)
    return { classificacao: 'pendente', tipo, motivo: motivosPendentes.join(' '), marcadores };
  return {
    classificacao: 'elegivel',
    tipo,
    motivo: 'Área de TI, nível, modalidade e localização atendem ao perfil.',
    marcadores,
  };
}
