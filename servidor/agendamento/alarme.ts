import type { Ambiente } from '../ambiente.ts';
import { configuracaoAtual } from '../banco-de-dados/configuracao.ts';
import { agendar } from './agenda.ts';
import { proximaBusca } from './horarios.ts';
import { emailConfigurado } from '../seguranca/credenciais-de-envio.ts';

const minuto = 60_000;
interface Plano {
  busca: number | null;
  revisao: number | null;
}

// Um único alarme acorda no primeiro compromisso. Sem agenda nem trabalho, fica desligado.
export class AgendaJobSignal {
  private estado: DurableObjectState;
  private ambiente: Ambiente;

  constructor(estado: DurableObjectState, ambiente: Ambiente) {
    this.estado = estado;
    this.ambiente = ambiente;
  }

  private async salvar(plano: Plano) {
    const proximo = Math.min(plano.busca ?? Infinity, plano.revisao ?? Infinity);
    const banco = this.estado.storage;
    await banco.transaction(async (transacao) => {
      await transacao.put('plano', plano);
      if (Number.isFinite(proximo)) await transacao.setAlarm(proximo);
      else await transacao.deleteAlarm();
    });
  }

  private async pendencias(emailAtivo: boolean) {
    const db = this.ambiente.DB;
    const ativa = await db
      .prepare(
        "SELECT 1 FROM execucoes WHERE estado IN ('pendente','em_andamento') AND total_fontes>0 LIMIT 1",
      )
      .first();
    if (ativa) return true;
    if (!emailAtivo) return false;
    const aviso = await db
      .prepare(
        `SELECT 1 FROM execucoes WHERE estado='concluida'
       AND email_estado IN ('pendente','erro','enviando','configuracao_pendente','desativado')
       AND (email_estado!='erro' OR email_tentativas<3) LIMIT 1`,
      )
      .first();
    return !!aviso && (await emailConfigurado(this.ambiente));
  }

  // Ler o D1 novamente aqui evita que uma resposta atrasada substitua preferências mais recentes.
  private async programar(acompanhar = false) {
    const configuracao = await configuracaoAtual(this.ambiente.DB);
    const pendente = acompanhar || (await this.pendencias(!!configuracao.email_ativo));
    const prevista = proximaBusca(configuracao);
    await this.salvar({
      busca: prevista ? Date.parse(prevista.replace(' ', 'T') + ':00-03:00') : null,
      revisao: pendente ? Date.now() + 5 * minuto : null,
    });
  }

  async fetch(pedido: Request) {
    const motivo = new URL(pedido.url).pathname;
    await this.estado.blockConcurrencyWhile(async () => {
      if (motivo === '/inicializar' && (await this.estado.storage.get('plano'))) return;
      await this.programar(motivo === '/acompanhar');
    });
    return new Response(null, { status: 204 });
  }

  async alarm() {
    const plano = await this.estado.storage.get<Plano>('plano');
    if (!plano) return;
    const agora = Date.now();
    const busca = plano.busca !== null && plano.busca <= agora;
    const revisao = plano.revisao !== null && plano.revisao <= agora;
    if (!busca && !revisao) {
      await this.salvar(plano);
      return;
    }
    // Uma falha prolongada no D1 não pode deixar as próximas buscas sem alarme.
    await this.estado.storage.setAlarm(agora + 5 * minuto);
    // A referência original preserva o horário mesmo se a entrega do alarme atrasar.
    await agendar(this.ambiente, new Date(busca ? plano.busca! : agora), busca);
    await this.estado.blockConcurrencyWhile(() => this.programar());
  }
}
