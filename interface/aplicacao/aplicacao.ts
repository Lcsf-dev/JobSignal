import { Component, HostListener, inject, signal } from '@angular/core';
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
  host: { '[class.escuro]': 'escuro()', '(document:keydown.escape)': 'mais() && menu(false)' },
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
  // Apenas o tema é persistido entre sessões. A chave continua sob controle da Sessao.
  escuro = signal(this.temaInicial());
  private temaInicial() {
    try {
      return localStorage.getItem('jobsignal_tema') === 'escuro';
    } catch {
      return false;
    }
  }
  alternarTema() {
    this.escuro.update((atual) => !atual);
    try {
      localStorage.setItem('jobsignal_tema', this.escuro() ? 'escuro' : 'claro');
    } catch {
      /* Navegadores com armazenamento bloqueado ainda permitem alternar o tema. */
    }
  }
  // Ao abrir a gaveta pelo teclado, levamos o foco para o primeiro controle visível.
  menu(aberto: boolean) {
    this.mais.set(aberto);
    requestAnimationFrame(() =>
      document.getElementById(aberto ? 'fechar-menu' : 'abrir-menu')?.focus(),
    );
  }
  // Se a tela crescer com a gaveta aberta, reativamos os controles da versão para computador.
  @HostListener('window:resize')
  ajustarMenu() {
    if (window.innerWidth > 980 && this.mais()) this.mais.set(false);
  }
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
