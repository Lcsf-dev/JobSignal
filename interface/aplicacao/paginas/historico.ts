// Os detalhes só são consultados quando a pessoa expande uma execução.
import { Component, inject, signal, effect } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Sessao } from '../servicos/sessao';
import { Listagem } from '../servicos/listagem';

import { Paginacao } from '../componentes/paginacao';
import { type Execucao, type TarefaExecucao } from '../modelos/dados';
import { data, rotulo, previsao, duracao } from '../utilitarios/formatacao';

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
  aberta = signal<number | null>(null);
  tarefas = signal<TarefaExecucao[] | null>(null);
  constructor() {
    effect(() => {
      const id = this.aberta();
      this.sessao.estado();
      this.lista.itens();
      if (id) void this.consultar(id);
    });
  }
  alternar(id: number) {
    this.tarefas.set(null);
    this.aberta.set(this.aberta() === id ? null : id);
  }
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
