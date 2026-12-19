import { Injectable, signal } from '@angular/core';
import { Comunicacao } from '../nucleo/comunicacao';
import { abas, type Aba, type Estado, type Vaga, type Configuracao } from '../modelos/dados';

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
  // Ao recarregar esta aba, tentamos recuperar e validar a chave que ficou no navegador.
  constructor() {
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
  // Acompanhar apenas o resumo diminui o número de chamadas durante uma busca.
  async resumo() {
    // Numeramos as consultas para ignorar respostas antigas que cheguem fora de ordem.
    const leitura = ++this.leitura;
    const anterior = this.estado()?.execucaoAtiva;
    const ultima = this.estado()?.ultimaExecucao?.id;
    const estado = await this.api.pedir<Estado>('estado');
    if (leitura !== this.leitura) return;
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
  // Antes de agendar a próxima leitura, descartamos o temporizador anterior.
  private programar() {
    clearTimeout(this.temporizador);
    if (!this.estado()) return;
    this.temporizador = setTimeout(
      async () => {
        if (this.ocupado()) {
          this.programar();
          return;
        }
        try {
          await this.resumo();
        } catch (erro) {
          this.falha(erro);
          this.programar();
        }
      },
      // Consultamos a cada quatro segundos durante a busca e a cada minuto em repouso.
      this.estado()?.execucaoAtiva ? 4000 : 60000,
    );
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
      await this.api.pedir('executar' + (fonte ? '?fonte=' + fonte : ''), 'POST');
      await this.resumo();
      this.revisao.update((n) => n + 1);
      this.aviso.set('Busca solicitada. Confira o progresso no painel.');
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
