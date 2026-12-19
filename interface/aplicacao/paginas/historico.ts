// Os detalhes só são consultados quando a pessoa expande uma execução.
import { Component, inject, signal, effect, computed } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Sessao } from '../servicos/sessao';
import { Listagem } from '../servicos/listagem';

import { BuscaAgora } from '../componentes/busca-agora';
import { Indicador } from '../componentes/indicador';
import { SituacaoBusca } from '../componentes/situacao-busca';
import { Paginacao } from '../componentes/paginacao';
import { type Execucao, type TarefaExecucao } from '../modelos/dados';
import { data, rotulo, previsao, duracao } from '../utilitarios/formatacao';

// O histórico combina a lista de execuções com o detalhe da busca selecionada.
@Component({
  selector: 'js-historico',
  imports: [FormsModule, Paginacao, BuscaAgora, Indicador, SituacaoBusca],
  templateUrl: './historico.html',
})
export class Historico {
  sessao = inject(Sessao);
  rotulo = rotulo;
  data = data;
  lista = new Listagem<Execucao>('execucoes');
  // Somamos apenas a página consultada. A API pode ter outras páginas para a mesma data.
  novas = computed(() => this.lista.itens().reduce((soma, item) => soma + item.novas, 0));
  duracao = duracao;
  previsao = previsao;
  // Guardamos o identificador da busca aberta e os resultados de seus sites em sinais separados.
  aberta = signal<number | null>(null);
  tarefas = signal<TarefaExecucao[] | null>(null);
  // O efeito acompanha mudanças nos dados que podem exigir uma nova leitura do detalhe.
  constructor() {
    effect(() => {
      const id = this.aberta();
      this.sessao.estado();
      this.lista.itens();
      if (id && this.lista.itens().some((item) => item.id === id)) void this.consultar(id);
      else if (id) this.aberta.set(null);
    });
  }
  // Repetir o clique na mesma busca fecha os detalhes.
  alternar(id: number) {
    this.tarefas.set(null);
    this.aberta.set(this.aberta() === id ? null : id);
  }
  // Cada pedido de tarefas leva o identificador da execução na própria rota.
  async consultar(id: number) {
    try {
      const lista = await this.sessao.api.pedir<TarefaExecucao[]>('execucoes/' + id + '/tarefas');
      if (this.aberta() === id) this.tarefas.set(lista);
    } catch (erro) {
      if (this.aberta() === id) {
        this.aberta.set(null);
        this.sessao.falha(erro);
      }
    }
  }
}
