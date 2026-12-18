// Incompatibilidades explícitas descartam a vaga. Evidências ausentes são acumuladas para explicar a pendência.
import { identificarCaracteristicas, normalizar, perfilInicial, type Perfil } from './perfil.ts';
export type TipoVaga =
  'estagio' | 'trainee' | 'junior' | 'analista_junior' | 'pleno' | 'senior' | 'lider_tecnico';
export type Classificacao = 'elegivel' | 'pendente' | 'descartada';
export type MarcadorAfirmativo = 'pcd' | 'mulheres';

export interface FiltrosAfirmativos {
  incluirPcd: boolean;
  incluirMulheres: boolean;
}

export interface VagaColetada {
  idExterno: string;
  titulo: string;
  empresa: string;
  url: string;
  localidade: string;
  descricao: string;
  publicadaEm?: string;
}

export interface ResultadoClassificacao {
  classificacao: Classificacao;
  tipo: TipoVaga | null;
  motivo: string;
  marcadores: MarcadorAfirmativo[];
}

// Usar o mesmo nível para coletar detalhes e classificar evita perder cargos novos.
function nivel(titulo: string): TipoVaga | null {
  if (/\b(tech(?:nical)?[ -]?(lead(?:er)?|lider)|lider(?:anca)? tecnic[oa])\b/.test(titulo))
    return 'lider_tecnico';
  if (/\b(estagio|estagiari[oa]s?)\b/.test(titulo)) return 'estagio';
  if (/\btrainee\b/.test(titulo)) return 'trainee';
  if (/\b(junior|jr)\b/.test(titulo))
    return /\b(analista|analyst)\b/.test(titulo) ? 'analista_junior' : 'junior';
  if (/\b(senior|sr)\b/.test(titulo)) return 'senior';
  if (/\b(pleno|plena|pl|mid[ -]level)\b/.test(titulo)) return 'pleno';
  return null;
}
export function consultarDetalhes(
  titulo: string,
  tipos = ['estagio', 'trainee', 'junior', 'analista_junior'],
) {
  const tipo = nivel(normalizar(titulo));
  return tipo !== null && tipos.includes(tipo);
}
const areaTi =
  /\b(ti|tech|techlead|technical lead|lider(?:anca)? tecnic[oa]|tecnic[oa] de sistemas|tecnologia|software|desenvolv\w*|programador\w*|programacao|frontend|front.end|backend|back.end|fullstack|full.stack|dados|data|bi|qa|testes?|suporte tecnico|infraestrutura|redes|seguranca da informacao|cyber|cloud|devops|sistemas|informatica|engenharia de software)\b/;
const brasil = /\b(brasil|brazil|br)\b/;
const restricaoExterior =
  /\b(only in|only for|residents? of|somente residentes?|apenas residentes?)\b.{0,50}\b(portugal|usa|united states|europe|europa|canada|uk|reino unido)\b/;

export function classificar(
  vaga: VagaColetada,
  tiposAtivos: TipoVaga[],
  filtrosAfirmativos: FiltrosAfirmativos = { incluirPcd: false, incluirMulheres: true },
  perfil: Perfil = perfilInicial,
  caracteristicas = identificarCaracteristicas(vaga),
): ResultadoClassificacao {
  const titulo = normalizar(vaga.titulo);
  const texto = normalizar(`${vaga.titulo} ${vaga.localidade} ${vaga.descricao.slice(0, 3000)}`);
  const motivosPendentes: string[] = [];
  const marcadores: MarcadorAfirmativo[] = [];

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
  const tipo = nivel(titulo);
  const { modalidade, negaRemoto, noturna, ufs } = caracteristicas;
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
  if (!modalidade && negaRemoto && perfil.modalidades.join() === 'remoto')
    return {
      classificacao: 'descartada',
      tipo,
      motivo: 'O anúncio exclui trabalho remoto.',
      marcadores,
    };
  if (!modalidade) motivosPendentes.push('Modalidade não confirmada.');
  if (perfil.noturnas && !noturna) motivosPendentes.push('Turno noturno não confirmado.');
  // O trabalho remoto abrange o Brasil. A lista de UFs limita apenas deslocamentos.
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
  if (restricaoExterior.test(texto)) {
    return {
      classificacao: 'descartada',
      tipo: null,
      motivo: 'Restrita a residentes de outro país.',
      marcadores,
    };
  }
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
  if (!tipo) motivosPendentes.push('Nível não confirmado no título.');
  else if (!tiposAtivos.includes(tipo))
    return {
      classificacao: 'descartada',
      tipo,
      motivo: 'Tipo de vaga desativado nos filtros.',
      marcadores,
    };

  if (!areaTi.test(texto)) motivosPendentes.push('Área de TI não confirmada.');
  const localizacao = texto.replace(/(?:https?:\/\/|www\.)\S+|(?:[\w-]+\.)+br\b/g, ' ');
  if (!brasil.test(localizacao) && !ufs.length) {
    motivosPendentes.push('Permissão para trabalhar residindo no Brasil não confirmada.');
  }

  if (motivosPendentes.length)
    return { classificacao: 'pendente', tipo, motivo: motivosPendentes.join(' '), marcadores };
  return {
    classificacao: 'elegivel',
    tipo,
    motivo: 'Área de TI, nível, modalidade e localização atendem ao perfil.',
    marcadores,
  };
}
