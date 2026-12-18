import { effect, inject, signal, untracked } from '@angular/core';
import { Sessao } from './sessao';

// A linha excedente indica se o botão Próxima deve aparecer.
// T representa o tipo de cada item. A mesma classe atende vagas, sites e execuções.
export class Listagem<T> {
  readonly sessao = inject(Sessao);
  // O Angular observa estes sinais e atualiza os cartões e controles quando os valores mudam.
  readonly itens = signal<T[]>([]);
  readonly pagina = signal(0);
  readonly mais = signal(false);
  readonly carregando = signal(false);
  readonly erro = signal('');
  // Mantemos separados o que está sendo digitado e o último filtro confirmado.
  filtros: Record<string, string> = {};
  private aplicados: Record<string, string> = {};
  private pedido = 0;
  // A página informa a rota da API e pode escolher quantos registros mostrar de uma vez.
  constructor(
    private rota: string,
    private tamanho = 20,
  ) {
    let anterior = '';
    // O efeito acompanha a aba e a revisão da sessão para saber quando consultar novamente.
    effect(() => {
      const aba = this.sessao.aba();
      this.sessao.revisao();
      // Ao trocar de aba, restauramos os filtros dela e reiniciamos a paginação.
      if (aba !== anterior) {
        anterior = aba;
        this.aplicados = this.sessao.filtros[aba] ?? {};
        this.filtros = { ...this.aplicados };
        this.itens.set([]);
        this.pagina.set(0);
      }
      // untracked lê a página sem fazer o efeito disparar a cada avanço ou retorno.
      void this.carregar(untracked(this.pagina));
    });
  }
  // Contamos apenas os filtros aplicados que têm algum valor preenchido.
  quantidade() {
    return Object.values(this.aplicados).filter(Boolean).length;
  }
  // Copiamos as escolhas para a sessão e começamos a pesquisa na página de índice zero.
  aplicar(limpar = false) {
    this.sessao.filtros[this.sessao.aba()] = this.aplicados = limpar ? {} : { ...this.filtros };
    if (limpar) this.filtros = {};
    void this.carregar(0);
  }
  // Cada consulta ganha um número para que uma resposta atrasada não substitua a mais recente.
  async carregar(pagina: number, rolar = false) {
    const numero = ++this.pedido;
    const aba = this.sessao.aba();
    this.carregando.set(true);
    this.erro.set('');
    // URLSearchParams transforma os filtros em parâmetros de consulta com a codificação correta.
    const parametros = new URLSearchParams({
      ...this.aplicados,
      pagina: String(pagina),
      tamanho: String(this.tamanho),
    });
    for (const chave of Object.keys(this.aplicados)) {
      if (!this.aplicados[chave]) parametros.delete(chave);
    }
    // As abas selecionam classificações distintas. O histórico também pede os anúncios arquivados.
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
        // Se o último item da página saiu da lista, tentamos a página anterior.
        await this.carregar(pagina - 1);
        return;
      }
      this.itens.set(itens.slice(0, this.tamanho));
      // Mostramos até o limite pedido e usamos o item extra para liberar a próxima página.
      this.mais.set(itens.length > this.tamanho);
      this.pagina.set(pagina);
      if (rolar) window.scrollTo({ top: 0 });
    } catch (erro) {
      if (numero === this.pedido && aba === this.sessao.aba()) {
        this.erro.set('Não foi possível atualizar a lista.');
        this.sessao.falha(erro);
      }
    } finally {
      // Só o pedido mais recente pode encerrar o indicador de carregamento.
      if (numero === this.pedido) this.carregando.set(false);
    }
  }
}
