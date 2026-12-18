import { Component, inject, signal } from '@angular/core';
import { Sessao } from './servicos/sessao';
import { Icone } from './componentes/icone';
import { Painel } from './paginas/painel';
import { Vagas } from './paginas/vagas';
import { Fontes } from './paginas/fontes';
import { Historico } from './paginas/historico';
import { Preferencias } from './paginas/preferencias';
import { Aba } from './modelos/dados';

// A estrutura principal alterna entre acesso, navegação e a página selecionada.
@Component({
  selector: 'js-aplicacao',
  imports: [Icone, Painel, Vagas, Fontes, Historico, Preferencias],
  templateUrl: './aplicacao.html',
  styleUrl: './aplicacao.css',
})
export class Aplicacao {
  sessao = inject(Sessao);
  principais: Aba[] = ['painel', 'vagas', 'fontes', 'historico'];
  mais = signal(false);
  navegar(aba: Aba) {
    this.mais.set(false);
    this.sessao.navegar(aba);
  }
  sair() {
    this.mais.set(false);
    this.sessao.sair();
  }
}
