import { Injectable, signal } from '@angular/core';
import { Comunicacao } from '../nucleo/comunicacao';
import {
  abas,
  type Aba,
  type Estado,
  type Vaga,
  type Configuracao,
  type Execucao,
} from '../modelos/dados';

// Coordena a sessão. Cada página carrega sua lista apenas quando fica visível.
// O Angular cria uma sessão compartilhada por toda a aplicação.
@Injectable({ providedIn: 'root' })
export class Sessao {
  readonly api = new Comunicacao();
  // Cada sinal representa um dado observado pela interface. set substitui o valor e update o calcula a partir do anterior.
  readonly estado = signal<Estado | null>(null);
  readonly aba = signal<Aba>('painel');
  readonly ocupado = signal(false);
  readonly erro = signal('');
  readonly aviso = signal('');
  // Aumentar a revisão avisa às listagens que os dados do servidor mudaram.
  readonly revisao = signal(0);
  readonly restaurando = signal(false);
  readonly desfazer = signal<Vaga | null>(null);
  readonly abas = abas;
  readonly menu = Object.keys(abas) as Aba[];
  filtros: Partial<Record<Aba, Record<string, string>>> = {};
  rascunho?: Configuracao;
  // A versão diferencia acessos sucessivos. A leitura diferencia pedidos dentro do mesmo acesso.
  private versao = 0;
  private temporizador?: ReturnType<typeof setTimeout>;
  private leitura = 0;
  private iniciada?: number;
  private horarioConsultado?: string;
  // Ao recarregar esta aba, tentamos recuperar e validar a chave que ficou no navegador.
  constructor() {
    document.addEventListener('visibilitychange', () => this.programar());
    const chave = sessionStorage.getItem('jobsignal_token');
    if (chave) {
      this.restaurando.set(true);
      void this.entrar(chave);
    }
  }
  // Só guardamos a chave se o servidor aceitar a consulta inicial ao resumo.
  async entrar(chave: string) {
    if (!chave.trim() || this.ocupado()) return;
    this.api.iniciar(chave.trim());
    await this.acao(async () => {
      await this.resumo();
      sessionStorage.setItem('jobsignal_token', chave.trim());
    });
    this.restaurando.set(false);
  }
  // Invalidamos respostas antigas, interrompemos as atualizações e limpamos os dados do acesso.
  sair() {
    this.versao++;
    this.leitura++;
    clearTimeout(this.temporizador);
    this.api.encerrar();
    sessionStorage.removeItem('jobsignal_token');
    this.estado.set(null);
    this.iniciada = undefined;
    this.horarioConsultado = undefined;
    this.ocupado.set(false);
    this.aba.set('painel');
    this.filtros = {};
    this.rascunho = undefined;
    this.limpar();
  }
  // Uma nova ação começa sem mensagens ou opções de desfazer da ação anterior.
  limpar() {
    this.erro.set('');
    this.aviso.set('');
    this.desfazer.set(null);
  }
  // Cancelamentos são esperados ao sair. Uma resposta 401 indica que o acesso precisa ser renovado.
  falha(erro: unknown) {
    if (erro instanceof DOMException && erro.name === 'AbortError') return;
    if (erro instanceof Error && 'status' in erro && erro.status === 401) this.sair();
    this.aviso.set('');
    this.erro.set(
      erro instanceof DOMException && erro.name === 'TimeoutError'
        ? 'A conexão demorou. Confira os dados antes de tentar novamente.'
        : erro instanceof Error
          ? erro.message
          : 'Ocorreu uma falha na conexão.',
    );
  }
  // As ações compartilham um bloqueio contra cliques repetidos e o mesmo tratamento de falhas.
  async acao(executar: () => Promise<void>) {
    if (this.ocupado()) return;
    const atual = this.versao;
    this.ocupado.set(true);
    this.limpar();
    try {
      await executar();
    } catch (erro) {
      if (atual === this.versao) this.falha(erro);
    } finally {
      // O bloco finally libera o próximo clique mesmo em caso de erro, se a sessão continuar a mesma.
      if (atual === this.versao) this.ocupado.set(false);
    }
  }
  // A navegação conserva filtros por aba e devolve o foco ao início do conteúdo.
  navegar(aba: Aba, filtros?: Record<string, string>) {
    this.limpar();
    if (filtros) this.filtros[aba] = filtros;
    if (aba === this.aba() && filtros) this.revisao.update((n) => n + 1);
    this.aba.set(aba);
    window.scrollTo({ top: 0 });
    // O cabeçalho é fixo. Receber foco não deve deslocar o título para trás dele.
    document.getElementById('conteudo')?.focus({ preventScroll: true });
  }
  // O resumo completo é carregado no acesso, nas ações do usuário e ao concluir uma busca.
  async resumo() {
    // Numeramos as consultas para ignorar respostas antigas que cheguem fora de ordem.
    const leitura = ++this.leitura;
    const anterior = this.estado()?.execucaoAtiva;
    const ultima = this.estado()?.ultimaExecucao?.id;
    const estado = await this.api.pedir<Estado>('estado');
    if (leitura !== this.leitura) return;
    this.iniciada = undefined;
    if (estado.proximaBusca !== this.horarioConsultado) this.horarioConsultado = undefined;
    this.estado.set(estado);
    if (
      !estado.execucaoAtiva &&
      (anterior || (ultima !== undefined && ultima !== estado.ultimaExecucao?.id))
    ) {
      this.revisao.update((n) => n + 1);
      this.aviso.set('Busca finalizada. Confira o histórico.');
    }
    this.programar();
  }
  // Em repouso o navegador só acorda no horário previsto, sem consultas periódicas.
  private programar(falhas = 0) {
    clearTimeout(this.temporizador);
    const estado = this.estado();
    if (!estado || document.hidden || falhas >= 3) return;
    const id = this.iniciada ?? estado.execucaoAtiva?.id;
    if (!id && (!estado.proximaBusca || estado.proximaBusca === this.horarioConsultado)) return;
    const espera = id
      ? 4000
      : Date.parse(estado.proximaBusca!.replace(' ', 'T') + ':00-03:00') + 10000 - Date.now();
    this.temporizador = setTimeout(
      async () => {
        if (document.hidden) return;
        if (this.ocupado()) return this.programar(falhas);
        try {
          await this.progresso(id);
        } catch (erro) {
          this.falha(erro);
          this.programar(falhas + 1);
        }
      },
      Math.max(4000, espera, falhas * 10000),
    );
  }

  private async progresso(id?: number) {
    const leitura = this.leitura;
    const caminho = id ? 'execucoes/' + id + '/progresso' : 'execucoes/progresso';
    const busca = await this.api.pedir<Execucao | null>(caminho);
    const estado = this.estado();
    if (!estado || leitura !== this.leitura || document.hidden) return;
    if (busca && ['pendente', 'em_andamento'].includes(busca.estado)) {
      this.iniciada = undefined;
      this.estado.set({ ...estado, execucaoAtiva: busca });
      this.programar();
    } else {
      await this.resumo();
      // Se o relógio do computador estiver adiantado, evite repetir o mesmo horário em laço.
      if (!id && estado.proximaBusca && estado.proximaBusca === this.estado()?.proximaBusca) {
        this.horarioConsultado = estado.proximaBusca;
        this.programar();
      }
    }
  }
  // A atualização manual pede outro resumo e avisa às listas para repetir suas consultas.
  atualizar() {
    return this.acao(async () => {
      await this.resumo();
      this.revisao.update((n) => n + 1);
    });
  }
  // Com um identificador consultamos apenas um site. Sem ele, pedimos todas as fontes ativas.
  buscar(fonte?: number) {
    return this.acao(async () => {
      const { execucaoId } = await this.api.pedir<{ execucaoId: number }>(
        'executar' + (fonte ? '?fonte=' + fonte : ''),
        'POST',
      );
      this.aviso.set('Busca solicitada. Confira o progresso no painel.');
      this.iniciada = execucaoId;
      this.programar();
      if (!document.hidden) await this.progresso(execucaoId);
      if (this.aba() === 'historico') this.revisao.update((n) => n + 1);
    });
  }
  // Registramos a leitura do anúncio separadamente do interesse ou da candidatura.
  async visualizar(vaga: Vaga) {
    if (vaga.visualizada_em) return;
    try {
      await this.api.pedir('vagas/' + vaga.id, 'PATCH', { visualizada: true });
      vaga.visualizada_em = new Date().toISOString();
      await this.resumo();
    } catch (erro) {
      this.falha(erro);
    }
  }
  // A escolha segue para a API. Depois, a interface atualiza os indicadores e a lista de vagas.
  acompanhar(vaga: Vaga, acompanhamento: string) {
    return this.acao(async () => {
      await this.api.pedir('vagas/' + vaga.id, 'PATCH', { acompanhamento });
      await this.resumo();
      this.revisao.update((n) => n + 1);
      const arquivada = ['candidatura', 'descartado'].includes(acompanhamento);
      if (arquivada) this.desfazer.set(vaga);
      this.aviso.set(
        arquivada
          ? 'Vaga movida para o histórico.'
          : vaga.arquivada_em
            ? 'Vaga restaurada.'
            : 'Acompanhamento salvo.',
      );
    });
  }
}
