import { Component, input } from '@angular/core';
import { Icone } from './icone';

// O mesmo indicador cabe nos cartões grandes do painel e nos resumos compactos das outras telas.
// O elemento pai decide se a métrica também funciona como um atalho.
@Component({
  selector: 'js-indicador',
  imports: [Icone],
  template: `
    <span class="simbolo" [attr.data-cor]="cor()"><js-icone [nome]="icone()" /></span>
    <span class="nome-indicador">{{ nome() }}</span>
    <strong>{{ valor() }}</strong>
    @if (detalhe()) {
      <small>{{ detalhe() }}</small>
    }
  `,
})
export class Indicador {
  icone = input.required<string>();
  nome = input.required<string>();
  valor = input.required<number>();
  detalhe = input('');
  cor = input<'azul' | 'verde' | 'roxo' | 'laranja' | 'neutro'>('azul');
}
