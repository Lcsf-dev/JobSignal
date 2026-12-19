// Os indicadores vêm do resumo. A lista recente pede apenas quatro oportunidades para o painel.
import { Component, inject } from '@angular/core';

import { Sessao } from '../servicos/sessao';
import { Listagem } from '../servicos/listagem';
import { Icone } from '../componentes/icone';

import { Indicador } from '../componentes/indicador';
import { BuscaAgora } from '../componentes/busca-agora';
import { GraficoBuscas } from '../componentes/grafico-buscas';
import { SituacaoBusca } from '../componentes/situacao-busca';
import { type Vaga, type Execucao } from '../modelos/dados';
import { data, rotulo, previsao } from '../utilitarios/formatacao';

// O HTML lê os indicadores da sessão e usa as funções de formatação abaixo.
@Component({
  selector: 'js-painel',
  imports: [Icone, Indicador, BuscaAgora, GraficoBuscas, SituacaoBusca],
  templateUrl: './painel.html',
})
export class Painel {
  sessao = inject(Sessao);
  rotulo = rotulo;
  data = data;
  previsao = previsao;
  // O segundo argumento limita a prévia a quatro vagas, mantendo a lista completa na aba Vagas.
  // O gráfico e a tabela dividem a mesma resposta da API, ordenada da busca mais recente à mais antiga.
  buscas = new Listagem<Execucao>('execucoes', 3);
  recentes = new Listagem<Vaga>('vagas', 4);
}
