import type { Ambiente } from './ambiente.ts';
import { api } from './api/rotas.ts';
import { resposta } from './api/respostas.ts';
import { agendar } from './agendamento/agenda.ts';
export { AgendaJobSignal } from './agendamento/alarme.ts';
import { processarTarefa } from './filas/processamento.ts';
// As três entradas do Worker recebem pedidos HTTP, horários do agendador e mensagens da fila.
// A Cloudflare chama uma destas três funções de acordo com a origem do evento.
export default {
  // O navegador pede a interface e a API no mesmo domínio. O início do caminho distingue os dois casos.
  async fetch(requisicao: Request, ambiente: Ambiente): Promise<Response> {
    if (!new URL(requisicao.url).pathname.startsWith('/api/'))
      return ambiente.ASSETS.fetch(requisicao);
    try {
      return await api(requisicao, ambiente);
    } catch (erro) {
      // Transformamos falhas conhecidas em respostas que a interface consegue apresentar.
      const mensagem = erro instanceof Error ? erro.message : 'Erro inesperado.';
      if (erro instanceof SyntaxError || mensagem.includes('URL') || mensagem.includes('Corpo'))
        return resposta({ erro: mensagem }, 400);
      if (mensagem.includes('UNIQUE constraint'))
        return resposta({ erro: 'Esta URL já foi cadastrada.' }, 409);
      console.error('Erro da API JobSignal', erro);
      return resposta({ erro: 'Não foi possível concluir a operação.' }, 500);
    }
  },
  // Compatibilidade com eventos já enviados pelo cron anterior à publicação.
  async scheduled(controlador: ScheduledController, ambiente: Ambiente): Promise<void> {
    await agendar(ambiente, new Date(controlador.scheduledTime));
  },
  // A fila entrega mensagens com identificadores. Os dados completos de cada tarefa ficam no banco.
  async queue(lote: MessageBatch, ambiente: Ambiente): Promise<void> {
    for (const mensagem of lote.messages) {
      try {
        const corpo = mensagem.body as { tarefaId?: unknown };
        if (!Number.isInteger(corpo?.tarefaId))
          throw new Error('Mensagem sem identificador de tarefa válido.');
        await processarTarefa(ambiente, corpo.tarefaId as number);
        // A confirmação informa à fila que a mensagem já foi processada.
        mensagem.ack();
      } catch (erro) {
        console.error('Falha da tarefa', erro);
        const detalhe = erro instanceof Error ? erro.message : '';
        // Em caso de falha, pedimos outra entrega e ajustamos a espera conforme o erro.
        mensagem.retry({
          delaySeconds: /Browser Run.*(?:HTTP\s*429|rate limit exceeded)/i.test(detalhe) ? 20 : 60,
        });
      }
    }
  },
} satisfies ExportedHandler<Ambiente>;
