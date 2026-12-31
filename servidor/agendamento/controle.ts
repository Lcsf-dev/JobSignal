import type { Ambiente } from '../ambiente.ts';

// A agenda é interna ao Worker. Nenhuma rota pública pode disparar o alarme.
export async function avisarAgenda(
  ambiente: Ambiente,
  motivo: 'inicializar' | 'preferencias' | 'acompanhar' | 'concluir',
) {
  const agenda = ambiente.AGENDA.get(ambiente.AGENDA.idFromName('jobsignal'));
  const resultado = await agenda.fetch('https://agenda/' + motivo, { method: 'POST' });
  if (!resultado.ok) throw Error('Não foi possível atualizar a agenda do JobSignal.');
}
