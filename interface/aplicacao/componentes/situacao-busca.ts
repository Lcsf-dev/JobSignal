import { Component, input } from '@angular/core';
import { rotulo } from '../utilitarios/formatacao';

// O estado da execução e o número de falhas dos sites são informações independentes.
@Component({
  selector: 'js-situacao-busca',
  template: `
    <span
      class="selo situacao"
      [class.verde]="estado() === 'concluida'"
      [class.atencao]="estado() !== 'concluida'"
      >{{ rotulo(estado()) }}</span
    >
  `,
})
export class SituacaoBusca {
  estado = input.required<string>();
  rotulo = rotulo;
}
