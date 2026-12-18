// Os números internos começam em zero. A primeira página aparece como 1 para o usuário.
import { Component, input } from '@angular/core';
import { Listagem } from '../servicos/listagem';
@Component({
  selector: 'js-paginacao',
  // Se a consulta falhar, oferecemos uma nova tentativa. Durante a carga, os botões ficam bloqueados.
  template: ` @if (lista().erro()) {
      <button (click)="lista().carregar(lista().pagina())">Tentar novamente</button>
    } @else if (lista().pagina() || lista().mais()) {
      <nav class="paginacao" aria-label="Paginação">
        <button
          [disabled]="!lista().pagina() || lista().carregando()"
          (click)="lista().carregar(lista().pagina() - 1, true)"
        >
          Anterior
        </button>
        <span>Página {{ lista().pagina() + 1 }}</span>
        <button
          [disabled]="!lista().mais() || lista().carregando()"
          (click)="lista().carregar(lista().pagina() + 1, true)"
        >
          Próxima
        </button>
      </nav>
    }`,
})
export class Paginacao<T> {
  // O componente recebe a própria listagem para trocar de página sem copiar os resultados.
  lista = input.required<Listagem<T>>();
}
