import { effect, inject, signal, untracked } from '@angular/core';
import { Sessao } from './sessao';

// A linha excedente indica se o botão Próxima deve aparecer.
export class Listagem<T> {
  readonly sessao = inject(Sessao);
  readonly itens = signal<T[]>([]);
  readonly pagina = signal(0);
  readonly mais = signal(false);
  readonly carregando = signal(false);
  readonly erro = signal('');
  filtros: Record<string, string> = {};
  private aplicados: Record<string, string> = {};
  private pedido = 0;
  constructor(
    private rota: string,
    private tamanho = 20,
  ) {
    let anterior = '';
    effect(() => {
      const aba = this.sessao.aba();
      this.sessao.revisao();
      if (aba !== anterior) {
        anterior = aba;
        this.aplicados = this.sessao.filtros[aba] ?? {};
        this.filtros = { ...this.aplicados };
        this.itens.set([]);
        this.pagina.set(0);
      }
      void this.carregar(untracked(this.pagina));
    });
  }
  quantidade() {
    return Object.values(this.aplicados).filter(Boolean).length;
  }
  aplicar(limpar = false) {
    this.sessao.filtros[this.sessao.aba()] = this.aplicados = limpar ? {} : { ...this.filtros };
    if (limpar) this.filtros = {};
    void this.carregar(0);
  }
  async carregar(pagina: number, rolar = false) {
    const numero = ++this.pedido;
    const aba = this.sessao.aba();
    this.carregando.set(true);
    this.erro.set('');
    const parametros = new URLSearchParams({
      ...this.aplicados,
      pagina: String(pagina),
      tamanho: String(this.tamanho),
    });
    for (const chave of Object.keys(this.aplicados)) {
      if (!this.aplicados[chave]) parametros.delete(chave);
    }
    if (aba === 'historico_vagas') parametros.set('arquivadas', '1');
    if (this.rota === 'vagas')
      parametros.set(
        'classificacao',
        aba === 'pendentes' ? 'pendente' : aba === 'descartadas' ? 'descartada' : 'elegivel',
      );
    try {
      const itens = await this.sessao.api.pedir<T[]>(this.rota + '?' + parametros);
      if (numero !== this.pedido || aba !== this.sessao.aba()) return;
      if (!itens.length && pagina > 0) {
        await this.carregar(pagina - 1);
        return;
      }
      this.itens.set(itens.slice(0, this.tamanho));
      this.mais.set(itens.length > this.tamanho);
      this.pagina.set(pagina);
      if (rolar) window.scrollTo({ top: 0 });
    } catch (erro) {
      if (numero === this.pedido && aba === this.sessao.aba()) {
        this.erro.set('Não foi possível atualizar a lista.');
        this.sessao.falha(erro);
      }
    } finally {
      if (numero === this.pedido) this.carregando.set(false);
    }
  }
}
