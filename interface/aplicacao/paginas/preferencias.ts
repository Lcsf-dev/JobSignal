// As opções de monitoramento afetam a coleta e os alertas. Os filtros da pesquisa são independentes.
import { Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Sessao } from '../servicos/sessao';

import { tipos, estados, modalidades } from '../modelos/dados';
import { rotulo } from '../utilitarios/formatacao';

@Component({
  selector: 'js-preferencias',
  imports: [FormsModule],
  templateUrl: './preferencias.html',
})
export class Preferencias {
  sessao = inject(Sessao);
  rotulo = rotulo;
  tipos = tipos;
  estados = estados;
  modalidades = modalidades;
  senha = '';
  mostrarSenha = false;
  // O formulário recebe uma cópia. Atualizar o painel não apaga o rascunho.
  configuracao = this.sessao.rascunho ?? this.copiar();
  constructor() {
    this.sessao.rascunho = this.configuracao;
  }
  copiar() {
    const original = structuredClone(this.sessao.estado()!.configuracao);
    return {
      ...original,
      pausado: !!original.pausado,
      email_ativo: !!original.email_ativo,
      incluir_pcd: !!original.incluir_pcd,
      incluir_mulheres: !!original.incluir_mulheres,
    };
  }
  alterada() {
    return JSON.stringify(this.configuracao) !== JSON.stringify(this.copiar());
  }
  alternar<T extends string>(lista: T[], valor: T) {
    const posicao = lista.indexOf(valor);
    if (posicao < 0) lista.push(valor);
    else lista.splice(posicao, 1);
  }
  salvar() {
    return this.sessao.acao(async () => {
      if (!this.configuracao.tipos.length || !this.configuracao.perfil.modalidades.length)
        throw Error('Selecione pelo menos um nível e uma modalidade.');
      if (this.configuracao.horario_manha === this.configuracao.horario_noite)
        throw Error('Escolha dois horários diferentes.');
      await this.sessao.api.pedir('configuracao', 'PUT', this.configuracao);
      await this.sessao.resumo();
      this.configuracao = this.copiar();
      this.sessao.rascunho = this.configuracao;
      this.sessao.aviso.set(
        'Preferências salvas. As regras serão aplicadas nas próximas consultas.',
      );
    });
  }
  salvarSenha() {
    return this.sessao.acao(async () => {
      await this.sessao.api.pedir('email/senha-app', 'PUT', { senha: this.senha });
      this.senha = '';
      this.mostrarSenha = false;
      await this.sessao.resumo();
      this.sessao.aviso.set('Senha de aplicativo salva.');
    });
  }
  testar() {
    return this.sessao.acao(async () => {
      const resposta = await this.sessao.api.pedir<{ mensagem: string }>('email/testar', 'POST');
      this.sessao.aviso.set(resposta.mensagem);
    });
  }
}
