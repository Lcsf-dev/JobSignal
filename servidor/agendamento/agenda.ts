import type { Ambiente } from '../ambiente.ts';
import { configuracaoAtual } from '../banco-de-dados/configuracao.ts';
import { criarExecucao, distribuirPendencias, revisarExecucoes } from '../filas/execucoes.ts';
import { notificarPendentes } from '../notificacoes/alertas.ts';
import { horariosDevidos } from './horarios.ts';
// Pausar impede novas buscas automáticas. A recuperação de tarefas continua funcionando.
export async function agendar(ambiente: Ambiente, instante: Date) {
  const configuracao = await configuracaoAtual(ambiente.DB);
  for (const [chave, prevista] of horariosDevidos(configuracao, instante))
    await criarExecucao(ambiente, chave, prevista);
  await distribuirPendencias(ambiente);
  await revisarExecucoes(ambiente);
  await notificarPendentes(ambiente);
}
