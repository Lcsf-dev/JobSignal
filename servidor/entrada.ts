import type { Ambiente } from './ambiente.ts';
import { api } from './api/rotas.ts';
import { resposta } from './api/respostas.ts';
import { agendar } from './agendamento/agenda.ts';
import { processarTarefa } from './filas/processamento.ts';
// As três entradas do Worker recebem pedidos HTTP, horários do agendador e mensagens da fila.
export default {
  async fetch(requisicao: Request, ambiente: Ambiente): Promise<Response> {
    if (!new URL(requisicao.url).pathname.startsWith('/api/'))
      return ambiente.ASSETS.fetch(requisicao);
    try {
      return await api(requisicao, ambiente);
    } catch (erro) {
      const mensagem = erro instanceof Error ? erro.message : 'Erro inesperado.';
      if (erro instanceof SyntaxError || mensagem.includes('URL') || mensagem.includes('Corpo'))
        return resposta({ erro: mensagem }, 400);
      if (mensagem.includes('UNIQUE constraint'))
        return resposta({ erro: 'Esta URL já foi cadastrada.' }, 409);
      console.error('Erro da API JobSignal', erro);
      return resposta({ erro: 'Não foi possível concluir a operação.' }, 500);
    }
  },
  async scheduled(controlador: ScheduledController, ambiente: Ambiente): Promise<void> {
    await agendar(ambiente, new Date(controlador.scheduledTime));
  },
  async queue(lote: MessageBatch, ambiente: Ambiente): Promise<void> {
    for (const mensagem of lote.messages) {
      try {
        const corpo = mensagem.body as { tarefaId?: unknown };
        if (!Number.isInteger(corpo?.tarefaId))
          throw new Error('Mensagem sem identificador de tarefa válido.');
        await processarTarefa(ambiente, corpo.tarefaId as number);
        mensagem.ack();
      } catch (erro) {
        console.error('Falha da tarefa', erro);
        const detalhe = erro instanceof Error ? erro.message : '';
        mensagem.retry({
          delaySeconds: /Browser Run.*(?:HTTP\s*429|rate limit exceeded)/i.test(detalhe) ? 20 : 60,
        });
      }
    }
  },
} satisfies ExportedHandler<Ambiente>;
