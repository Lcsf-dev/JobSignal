import { Component, input, inject } from '@angular/core';
import { Vaga } from '../modelos/dados';
import { Sessao } from '../servicos/sessao';
import { Icone } from './icone';
import { data, rotulo } from '../utilitarios/formatacao';

// O mesmo cartão atende às três classificações e ao histórico.
// O seletor liga a tag js-cartao ao HTML que apresenta cada oportunidade.
@Component({ selector: 'js-cartao', imports: [Icone], templateUrl: './cartao-vaga.html' })
export class CartaoVaga {
  // input.required obriga a página a fornecer a vaga que este cartão vai mostrar.
  vaga = input.required<Vaga>();
  sessao = inject(Sessao);
  // O HTML usa estas funções para converter datas e códigos em textos legíveis.
  data = data;
  rotulo = rotulo;
}
