// O nome da aba determina a classificação. A lista separa os filtros de cada aba.
import { Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Sessao } from '../servicos/sessao';
import { Listagem } from '../servicos/listagem';
import { Icone } from '../componentes/icone';
import { Paginacao } from '../componentes/paginacao';
import { tipos, estados, modalidades, type Vaga } from '../modelos/dados';
import { rotulo } from '../utilitarios/formatacao';
import { CartaoVaga } from '../componentes/cartao-vaga';
// As abas de oportunidades compartilham este componente e o cartão individual.
@Component({
  selector: 'js-vagas',
  imports: [FormsModule, Icone, Paginacao, CartaoVaga],
  templateUrl: './vagas.html',
})
export class Vagas {
  sessao = inject(Sessao);
  rotulo = rotulo;
  // O botão Mais filtros controla somente a visibilidade dos campos avançados.
  extras = false;
  // No celular, abrimos espaço para os anúncios e mantemos os critérios aplicados.
  abertos = !matchMedia('(max-width: 650px)').matches;
  filtrar() {
    this.lista.aplicar();
    if (matchMedia('(max-width: 650px)').matches) {
      this.abertos = false;
      const botao = document.querySelector<HTMLButtonElement>('.alternar-filtros');
      botao?.focus({ preventScroll: true });
      botao?.scrollIntoView({ block: 'nearest' });
    }
  }
  // A listagem combina a aba atual com os filtros antes de consultar a rota de vagas.
  lista = new Listagem<Vaga>('vagas');
  tipos = tipos;
  estados = estados;
  modalidades = modalidades;
}
