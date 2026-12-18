import { Injectable, signal } from '@angular/core';
import { Comunicacao } from '../nucleo/comunicacao';
import { abas, type Aba, type Estado, type Vaga, type Configuracao } from '../modelos/dados';

// Coordena a sessão. Cada página carrega sua lista apenas quando fica visível.
@Injectable({ providedIn: 'root' })
export class Sessao {
  readonly api = new Comunicacao();
  readonly estado = signal<Estado | null>(null);
  readonly aba = signal<Aba>('painel');
  readonly ocupado = signal(false);
  readonly erro = signal('');
  readonly aviso = signal('');
  readonly revisao = signal(0);
  readonly restaurando = signal(false);
  readonly desfazer = signal<Vaga | null>(null);
  readonly abas = abas;
  readonly menu = Object.keys(abas) as Aba[];
  filtros: Partial<Record<Aba, Record<string, string>>> = {};
  rascunho?: Configuracao;
  private versao = 0;
  private temporizador?: ReturnType<typeof setTimeout>;
  private leitura = 0;
  constructor() {
    const chave = sessionStorage.getItem('jobsignal_token');
    if (chave) {
      this.restaurando.set(true);
      void this.entrar(chave);
    }
  }
  async entrar(chave: string) {
    if (!chave.trim() || this.ocupado()) return;
    this.api.iniciar(chave.trim());
    await this.acao(async () => {
      await this.resumo();
      sessionStorage.setItem('jobsignal_token', chave.trim());
    });
    this.restaurando.set(false);
  }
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
  limpar() {
    this.erro.set('');
    this.aviso.set('');
    this.desfazer.set(null);
  }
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
      if (atual === this.versao) this.ocupado.set(false);
    }
  }
  navegar(aba: Aba, filtros?: Record<string, string>) {
    this.limpar();
    if (filtros) this.filtros[aba] = filtros;
    if (aba === this.aba() && filtros) this.revisao.update((n) => n + 1);
    this.aba.set(aba);
    window.scrollTo({ top: 0 });
    document.getElementById('conteudo')?.focus();
  }
  // Acompanhar apenas o resumo diminui o número de chamadas durante uma busca.
  async resumo() {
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
      this.estado()?.execucaoAtiva ? 4000 : 60000,
    );
  }
  atualizar() {
    return this.acao(async () => {
      await this.resumo();
      this.revisao.update((n) => n + 1);
    });
  }
  buscar(fonte?: number) {
    return this.acao(async () => {
      await this.api.pedir('executar' + (fonte ? '?fonte=' + fonte : ''), 'POST');
      await this.resumo();
      this.revisao.update((n) => n + 1);
      this.aviso.set('Busca solicitada. Confira o progresso no painel.');
    });
  }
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
