import { Component, computed, input } from '@angular/core';
import { Execucao } from '../modelos/dados';
import { data } from '../utilitarios/formatacao';

// As barras usam os totais de vagas novas das tarefas de cada execução, inclusive quando o total é zero.
@Component({ selector: 'js-grafico-buscas', templateUrl: './grafico-buscas.html' })
export class GraficoBuscas {
  buscas = input.required<Execucao[]>();
  data = data;
  // A tabela começa pela mais nova. O gráfico segue a ordem do tempo sem modificar a tabela.
  cronologia = computed(() => this.buscas().slice().reverse());
  total = computed(() => this.buscas().reduce((soma, busca) => soma + busca.novas, 0));
  // Quatro intervalos de altura igual deixam a escala legível mesmo com poucos resultados.
  intervalo = computed(() =>
    Math.max(1, Math.ceil(Math.max(0, ...this.buscas().map((b) => b.novas)) / 4)),
  );
}
