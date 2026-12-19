import { Component, inject } from '@angular/core';
import { Sessao } from '../servicos/sessao';
import { Icone } from './icone';

// Painel e histórico iniciam a mesma busca. O bloqueio evita pedidos duplicados durante a execução.
@Component({
  selector: 'js-busca-agora',
  imports: [Icone],
  template: `
    @if (sessao.estado(); as estado) {
      <button
        class="primario"
        (click)="sessao.buscar()"
        [disabled]="sessao.ocupado() || !!estado.execucaoAtiva || !estado.fontesAtivas"
      >
        <js-icone nome="busca" />{{ estado.execucaoAtiva ? 'Buscando…' : 'Buscar agora' }}
      </button>
    }
  `,
})
export class BuscaAgora {
  sessao = inject(Sessao);
}
