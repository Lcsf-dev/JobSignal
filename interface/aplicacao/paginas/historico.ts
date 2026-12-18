// Os detalhes só são consultados quando a pessoa expande uma execução.
import { Component, inject, signal, effect } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Sessao } from '../servicos/sessao';
import { Listagem } from '../servicos/listagem';

import { Paginacao } from '../componentes/paginacao';
import { type Execucao, type TarefaExecucao } from '../modelos/dados';
import { data, rotulo, previsao, duracao } from '../utilitarios/formatacao';

// O histórico combina a lista de execuções com o detalhe da busca selecionada.
@Component({
  selector: 'js-historico',
  imports: [FormsModule, Paginacao],
  templateUrl: './historico.html',
})
export class Historico {
  sessao = inject(Sessao);
  rotulo = rotulo;
  data = data;
  lista = new Listagem<Execucao>('execucoes');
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
      if (id) void this.consultar(id);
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
      this.aberta.set(null);
      this.sessao.falha(erro);
    }
  }
}
