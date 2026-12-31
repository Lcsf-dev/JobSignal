// As opções de monitoramento afetam a coleta e os alertas. Os filtros da pesquisa são independentes.
import { Component, inject } from '@angular/core';
import { Icone } from '../componentes/icone';
import { FormsModule } from '@angular/forms';
import { Sessao } from '../servicos/sessao';

import { tipos, estados, modalidades } from '../modelos/dados';
import { rotulo } from '../utilitarios/formatacao';

// O formulário é ligado ao componente pelo FormsModule do Angular.
@Component({
  selector: 'js-preferencias',
  imports: [FormsModule, Icone],
  templateUrl: './preferencias.html',
})
export class Preferencias {
  sessao = inject(Sessao);
  rotulo = rotulo;
  tipos = tipos;
  estados = estados;
  modalidades = modalidades;
  // A senha fica separada do objeto de preferências enviado pelo formulário principal.
  senha = '';
  mostrarSenha = false;
  // O formulário recebe uma cópia. Atualizar o painel não apaga o rascunho.
  // Ao voltar de outra aba, recuperamos o que a pessoa já tinha preenchido.
  configuracao = this.sessao.rascunho ?? this.copiar();
  // Guardamos na sessão a referência ao rascunho que o formulário está editando.
  constructor() {
    this.sessao.rascunho = this.configuracao;
  }
  // A cópia independente evita alterar os dados salvos. Dois sinais de exclamação convertem valores em booleanos.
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
  // Comparamos os dados do formulário com a configuração salva para destacar mudanças pendentes.
  alterada() {
    return JSON.stringify(this.configuracao) !== JSON.stringify(this.copiar());
  }
  // Se a opção já está na lista, o clique a remove. Caso contrário, o clique a inclui.
  alternar<T extends string>(lista: T[], valor: T) {
    const posicao = lista.indexOf(valor);
    if (posicao < 0) lista.push(valor);
    else lista.splice(posicao, 1);
  }
  // Validamos as escolhas antes do envio e recarregamos os valores confirmados pela API.
  salvar() {
    return this.sessao.acao(async () => {
      if (!this.configuracao.tipos.length || !this.configuracao.perfil.modalidades.length)
        throw Error('Selecione pelo menos um nível e uma modalidade.');
      if (
        this.configuracao.manha_ativa &&
        this.configuracao.noite_ativa &&
        this.configuracao.horario_manha === this.configuracao.horario_noite
      )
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
  // A senha de aplicativo segue por uma rota própria para o servidor proteger a credencial.
  salvarSenha() {
    return this.sessao.acao(async () => {
      await this.sessao.api.pedir('email/senha-app', 'PUT', { senha: this.senha });
      this.senha = '';
      this.mostrarSenha = false;
      await this.sessao.resumo();
      this.sessao.aviso.set('Senha de aplicativo salva.');
    });
  }
  // O servidor tenta enviar uma mensagem com as configurações salvas.
  testar() {
    return this.sessao.acao(async () => {
      const resposta = await this.sessao.api.pedir<{ mensagem: string }>('email/testar', 'POST');
      this.sessao.aviso.set(resposta.mensagem);
    });
  }
}
