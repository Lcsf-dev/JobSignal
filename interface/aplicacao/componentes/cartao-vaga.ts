import { Component, input, inject } from '@angular/core';
import { Vaga } from '../modelos/dados';
import { Sessao } from '../servicos/sessao';
import { Icone } from './icone';
import { data, rotulo } from '../utilitarios/formatacao';

// O mesmo cartão atende às três classificações e ao histórico.
@Component({ selector: 'js-cartao', imports: [Icone], templateUrl: './cartao-vaga.html' })
export class CartaoVaga {
  vaga = input.required<Vaga>();
  sessao = inject(Sessao);
  data = data;
  rotulo = rotulo;
}
