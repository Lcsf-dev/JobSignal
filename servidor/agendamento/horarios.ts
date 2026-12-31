// Todos os cálculos da agenda usam o fuso de Brasília, independentemente do local do servidor.
import type { Configuracao } from '../ambiente.ts';

// Separar dia e hora no fuso de Brasília evita depender do relógio local do servidor.
function agoraBrasilia(data = new Date()): { dia: string; hora: string; minutos: number } {
  const partes = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(data);
  const valor = (tipo: string) => partes.find((parte) => parte.type === tipo)?.value ?? '00';
  const hora = `${valor('hour')}:${valor('minute')}`;
  return {
    dia: `${valor('year')}-${valor('month')}-${valor('day')}`,
    hora,
    minutos: Number(valor('hour')) * 60 + Number(valor('minute')),
  };
}

// Converter horas em minutos permite comparar horários com uma única unidade.
function minutos(hora: string): number {
  const [h, m] = hora.split(':').map(Number);
  return h * 60 + m;
}

// Mantemos os índices originais para preservar a chave de cada busca.
function horariosAtivos(configuracao: Configuracao) {
  if (configuracao.pausado) return [];
  return [configuracao.horario_manha, configuracao.horario_noite]
    .map((hora, indice) => ({ hora, indice }))
    .filter(
      ({ indice }) => (indice === 0 ? configuracao.manha_ativa : configuracao.noite_ativa) !== 0,
    );
}
export function proximaBusca(configuracao: Configuracao): string | null {
  const horarios = horariosAtivos(configuracao)
    .map(({ hora }) => hora)
    .sort();
  if (!horarios.length) return null;
  const agora = agoraBrasilia();
  for (const hora of horarios) {
    if (minutos(hora) > agora.minutos) return `${agora.dia} ${hora}`;
  }
  // Se os dois horários de hoje já passaram, procuramos o primeiro de amanhã.
  const amanha = new Date(`${agora.dia}T12:00:00Z`);
  amanha.setUTCDate(amanha.getUTCDate() + 1);
  return `${amanha.toISOString().slice(0, 10)} ${horarios[0]}`;
}

// Em caso de atraso, à meia-noite ainda pode haver uma busca
// de ontem na janela de dez minutos. A chave impede duplicação em gatilhos vizinhos.
// A agenda compara o instante recebido com os horários salvos nas preferências.
export function horariosDevidos(configuracao: Configuracao, instante: Date) {
  const previstos = new Map<string, string>();
  if (configuracao.pausado) return previstos;
  const alteracao = agoraBrasilia(new Date(configuracao.atualizado_em.replace(' ', 'T') + 'Z'));
  const horarios = horariosAtivos(configuracao);
  // Percorremos dez minutos, do mais antigo ao atual, para tolerar pequenos atrasos do relógio.
  for (let atraso = 9; atraso >= 0; atraso--) {
    const atual = agoraBrasilia(new Date(instante.getTime() - atraso * 60000));
    const horario = horarios.find(({ hora }) => hora === atual.hora);
    const prevista = atual.dia + ' ' + atual.hora;
    // Ignoramos horários anteriores à alteração das preferências para evitar buscas retroativas.
    if (horario && prevista >= alteracao.dia + ' ' + alteracao.hora)
      previstos.set(atual.dia + ':' + (horario.indice + 1) + ':' + atual.hora, prevista);
  }
  return previstos;
}
