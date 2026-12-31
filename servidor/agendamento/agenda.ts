import type { Ambiente } from '../ambiente.ts';
import { configuracaoAtual } from '../banco-de-dados/configuracao.ts';
import { criarExecucao, distribuirPendencias, revisarExecucoes } from '../filas/execucoes.ts';
import { notificarPendentes } from '../notificacoes/alertas.ts';
import { horariosDevidos } from './horarios.ts';
export async function encerrarVencidas(ambiente: Ambiente) {
  // Um prazo explícito independe do próximo sucesso do coletor. A ausência sem prazo exige duas leituras.
  await ambiente.DB.prepare(
    "UPDATE vagas SET encerrada_em=CURRENT_TIMESTAMP WHERE encerrada_em IS NULL AND inscricoes_ate IS NOT NULL AND inscricoes_ate <= strftime('%Y-%m-%dT%H:%M:%fZ','now')",
  ).run();
}

// Uma revisão de pendências não inicia buscas, mesmo quando próxima de um horário.
export async function agendar(ambiente: Ambiente, instante: Date, buscar = true) {
  await encerrarVencidas(ambiente);
  if (buscar) {
    const configuracao = await configuracaoAtual(ambiente.DB);
    for (const [chave, prevista] of horariosDevidos(configuracao, instante))
      await criarExecucao(ambiente, chave, prevista);
  }
  // Depois de criar as buscas, enviamos as tarefas à fila e conferimos as que já terminaram.
  await distribuirPendencias(ambiente);
  await revisarExecucoes(ambiente);
  await notificarPendentes(ambiente);
}
