// Mesmos nomes de campos recebidos do servidor.
// Estes nomes internos são as opções válidas para a navegação.
export type Aba =
  | 'painel'
  | 'fontes'
  | 'vagas'
  | 'pendentes'
  | 'descartadas'
  | 'historico_vagas'
  | 'historico'
  | 'ajustes';
// Um nível precisa corresponder a um dos códigos aceitos pelo servidor.
export type Tipo =
  'estagio' | 'trainee' | 'junior' | 'analista_junior' | 'pleno' | 'senior' | 'lider_tecnico';

// Estes campos ligam o formulário de preferências à configuração devolvida pela API.
export interface Configuracao {
  perfil: { modalidades: string[]; noturnas: boolean; estados: string[] };
  horario_manha: string;
  horario_noite: string;
  manha_ativa: boolean;
  noite_ativa: boolean;
  tipos: Tipo[];
  pausado: boolean | number;
  incluir_pcd: boolean | number;
  incluir_mulheres: boolean | number;
  email_remetente: string;
  email_destinatario: string;
  email_ativo: boolean | number;
}
// Uma execução resume o andamento de uma busca que pode consultar várias fontes.
export interface Execucao {
  novas: number;
  id: number;
  prevista_em: string;
  iniciada_em: string;
  concluida_em: string | null;
  estado: string;
  total_fontes: number;
  concluida_fontes: number;
  erros: number;
  email_estado?: string;
  email_erro?: string | null;
  email_total_vagas?: number;
}
// Uma tarefa pertence a uma única fonte e pode falhar sem interromper as demais.
export interface TarefaExecucao {
  id: number;
  fonte: string;
  estado: string;
  tentativas: number;
  vagas_lidas: number;
  vagas_novas: number;
  erro: string | null;
}
// O resumo traz os dados usados por mais de uma tela. As listas completas chegam à parte.
export interface Estado {
  execucaoAtiva: Execucao | null;
  plataformas: string[];
  fontesComErro: number;
  interesses: number;
  candidaturas: number;
  novas: number;
  configuracao: Configuracao;
  credencialExterna: boolean;
  emailConfigurado: boolean;
  proximaBusca: string | null;
  fontesCadastradas: number;
  fontesAtivas: number;
  fontesSemIntegracao: number;
  fontesPausadas: number;
  vagasElegiveis: number;
  vagasPendentes: number;
  ultimaExecucao: Execucao | null;
}
// Uma fonte representa o site configurado e a situação da última consulta.
export interface Fonte {
  id: number;
  nome: string;
  url: string;
  plataforma: string;
  ativa: number;
  estado: string;
  ultima_consulta: string | null;
  ultimo_erro: string | null;
  total_vagas: number;
}
// O cartão usa estes campos para apresentar a vaga e recuperar seu acompanhamento.
export interface Vaga {
  descricao?: string | null;
  requisitos?: string | null;
  tecnologias?: string | null;
  contratacao?: string | null;
  remuneracao?: string | null;
  inscricoes_ate?: string | null;
  noturna: number | null;
  estados: string;
  modalidade: string | null;
  repeticoes: number;
  visualizada_em: string | null;
  encerrada_em: string | null;
  ultima_confirmacao: string;
  id: number;
  titulo: string;
  empresa: string;
  url: string;
  localidade: string;
  tipo: string | null;
  classificacao: string;
  motivo: string;
  marcadores: string;
  acompanhamento: string;
  primeira_deteccao: string;
  arquivada_em: string | null;
  publicada_em: string | null;
  notificada_em: string | null;
  fonte_nome: string;
}
// A chave é usada pelo programa e o valor é o texto visível no menu.
export const abas: Record<Aba, string> = {
  painel: 'Painel',
  vagas: 'Vagas',
  fontes: 'Sites',
  pendentes: 'Pendentes',
  descartadas: 'Descartadas',
  historico_vagas: 'Histórico de vagas',
  historico: 'Histórico de buscas',
  ajustes: 'Configurações',
};
// O formulário e os filtros usam as mesmas opções de nível.
export const tipos: Tipo[] = [
  'estagio',
  'trainee',
  'junior',
  'analista_junior',
  'pleno',
  'senior',
  'lider_tecnico',
];
// As siglas evitam grafias diferentes para o mesmo estado.
export const estados =
  'AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO'.split(' ');
// As modalidades aparecem tanto no perfil quanto na pesquisa de vagas.
export const modalidades = ['remoto', 'hibrido', 'presencial'];
