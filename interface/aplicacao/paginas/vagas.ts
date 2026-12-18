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
  // A largura inicial da janela determina se a área de filtros começa aberta.
  ampla = matchMedia('(min-width: 801px)').matches;
  // A listagem combina a aba atual com os filtros antes de consultar a rota de vagas.
  lista = new Listagem<Vaga>('vagas');
  tipos = tipos;
  estados = estados;
  modalidades = modalidades;
}
