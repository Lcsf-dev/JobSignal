import type { Ambiente } from '../ambiente.ts';
import { configuracaoAtual } from '../banco-de-dados/configuracao.ts';
import { criarExecucao, distribuirPendencias, revisarExecucoes } from '../filas/execucoes.ts';
import { notificarPendentes } from '../notificacoes/alertas.ts';
import { horariosDevidos } from './horarios.ts';
// Pausar impede novas buscas automáticas. A recuperação de tarefas continua funcionando.
// Um disparo do relógio também serve para recuperar trabalho pendente de disparos anteriores.
export async function agendar(ambiente: Ambiente, instante: Date) {
  const configuracao = await configuracaoAtual(ambiente.DB);
  // Cada horário devido tem uma chave que evita iniciar a mesma busca automática duas vezes.
  for (const [chave, prevista] of horariosDevidos(configuracao, instante))
    await criarExecucao(ambiente, chave, prevista);
  // Depois de criar as buscas, enviamos as tarefas à fila e conferimos as que já terminaram.
  await distribuirPendencias(ambiente);
  await revisarExecucoes(ambiente);
  await notificarPendentes(ambiente);
}
