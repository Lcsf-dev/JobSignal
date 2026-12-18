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
  // O campo imports libera estas tags para uso em aplicacao.html.
  imports: [Icone, Painel, Vagas, Fontes, Historico, Preferencias],
  templateUrl: './aplicacao.html',
  styleUrl: './aplicacao.css',
})
export class Aplicacao {
  // inject pede ao Angular a mesma sessão que as páginas e os cartões usam.
  sessao = inject(Sessao);
  principais: Aba[] = ['painel', 'vagas', 'fontes', 'historico'];
  // Um sinal avisa a tela quando seu valor muda. Aqui ele controla o menu do celular.
  mais = signal(false);
  // Fechamos o menu antes de pedir à sessão que troque a aba.
  navegar(aba: Aba) {
    this.mais.set(false);
    this.sessao.navegar(aba);
  }
  // A sessão cuida da chave e dos dados. O componente fecha a navegação.
  sair() {
    this.mais.set(false);
    this.sessao.sair();
  }
}
