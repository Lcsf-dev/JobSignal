// Os indicadores vêm do resumo. A lista recente pede apenas quatro oportunidades para o painel.
import { Component, inject } from '@angular/core';

import { Sessao } from '../servicos/sessao';
import { Listagem } from '../servicos/listagem';
import { Icone } from '../componentes/icone';

import { type Vaga } from '../modelos/dados';
import { data, rotulo, previsao } from '../utilitarios/formatacao';

// O HTML lê os indicadores da sessão e usa as funções de formatação abaixo.
@Component({ selector: 'js-painel', imports: [Icone], templateUrl: './painel.html' })
export class Painel {
  sessao = inject(Sessao);
  rotulo = rotulo;
  data = data;
  previsao = previsao;
  // O segundo argumento limita a prévia a quatro vagas, mantendo a lista completa na aba Vagas.
  recentes = new Listagem<Vaga>('vagas', 4);
}
