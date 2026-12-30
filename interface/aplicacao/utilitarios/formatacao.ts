// O servidor envia códigos curtos. Esta tabela fornece os textos que aparecem na interface.
const nomes: Record<string, string> = {
  estagio: 'Estágio',
  trainee: 'Trainee',
  junior: 'Júnior',
  analista_junior: 'Analista júnior',
  pleno: 'Pleno',
  senior: 'Sênior',
  lider_tecnico: 'Tech Lead',
  remoto: 'Remoto',
  hibrido: 'Híbrido',
  presencial: 'Presencial',
  elegivel: 'Elegível',
  concluida: 'Concluída',
  em_andamento: 'Em andamento',
  em_execucao: 'Consultando',
  sem_fontes: 'Nenhum site disponível',
  erro_final: 'Falha',
  erro: 'Erro',
  configuracao_pendente: 'Configuração pendente',
  envio_incerto: 'Envio aguardando confirmação',
  sem_vagas: 'Sem novidades',
  desativado: 'Desativado',
  novo: 'Nova',
  interesse: 'Tenho interesse',
  candidatura: 'Me candidatei',
  descartado: 'Descartada por mim',
  pendente: 'Pendente',
  apinfo: 'APInfo',
  ciandt: 'CI&T',
  ibm: 'IBM',
  nttdata: 'NTT DATA',
  inhire: 'InHire',
  jobposting: 'Portal oficial (JobPosting)',
  smartrecruiters: 'SmartRecruiters',
  successfactors: 'SuccessFactors',
  recrutai: 'Recrut.ai',
  infojobs: 'InfoJobs',
  vagas: 'Vagas.com',
  integracao_pendente: 'Sem integração',
};
// Centralizar os rótulos mantém o mesmo nome em filtros, indicadores e cartões.
export function rotulo(valor?: string | null) {
  return valor
    ? (nomes[valor] ?? valor.charAt(0).toUpperCase() + valor.slice(1).replaceAll('_', ' '))
    : 'A confirmar';
}
// O banco usa UTC. A previsão já está no horário de Brasília.
// O fuso explícito faz os horários seguirem Brasília mesmo em outro computador.
const formato = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'short',
  timeStyle: 'short',
  timeZone: 'America/Sao_Paulo',
});
// As datas do banco chegam com espaço e sem fuso. T e Z indicam ao navegador a hora em UTC.
function instante(valor: string) {
  return new Date(valor.includes('T') ? valor : valor.replace(' ', 'T') + 'Z');
}
// Tratamos a ausência de data e o valor inválido antes de exibir o horário.
export function data(valor?: string | null) {
  if (!valor) return 'Ainda não';
  const momento = instante(valor);
  return isNaN(momento.getTime()) ? 'Não informada' : formato.format(momento);
}
// Comparamos o dia previsto com hoje e amanhã para facilitar a leitura da agenda.
export function previsao(valor: string | null) {
  if (!valor) return 'Em pausa';
  if (valor.includes('T')) return data(valor);
  const [dia, hora] = valor.split(' ');
  const hoje = formato.format(new Date()).slice(0, 10);
  const amanha = formato.format(new Date(Date.now() + 86400000)).slice(0, 10);
  const local = dia.split('-').reverse().join('/');
  return (local === hoje ? 'Hoje' : local === amanha ? 'Amanhã' : local) + ' às ' + hora;
}
// A diferença entre os instantes permite mostrar quanto tempo a consulta levou.
export function duracao(inicio: string, fim: string | null) {
  const segundos = Math.max(
    0,
    Math.round(((fim ? instante(fim).getTime() : Date.now()) - instante(inicio).getTime()) / 1000),
  );
  return Math.floor(segundos / 60) + ' min ' + (segundos % 60) + ' s';
}
