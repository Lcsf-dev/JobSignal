// Identificar a plataforma apenas analisa o endereço. O cadastro só é gravado ao confirmar.
import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Sessao } from '../servicos/sessao';
import { Listagem } from '../servicos/listagem';

import { Icone } from '../componentes/icone';
import { Indicador } from '../componentes/indicador';
import { Paginacao } from '../componentes/paginacao';
import { type Fonte } from '../modelos/dados';
import { data, rotulo } from '../utilitarios/formatacao';

// O componente conecta o formulário de sites ao modelo de dados e à paginação.
@Component({
  selector: 'js-fontes',
  imports: [FormsModule, Paginacao, Icone, Indicador],
  templateUrl: './fontes.html',
})
export class Fontes {
  sessao = inject(Sessao);
  rotulo = rotulo;
  data = data;
  // A rota fontes fornece os cartões. Os campos abaixo pertencem à edição de um site.
  lista = new Listagem<Fonte>('fontes');
  nome = '';
  url = '';
  edicao?: number;
  plataforma = signal('');
  // Sem uma fonte, o formulário volta ao modo de cadastro. Com ela, preenchemos a edição.
  editar(fonte?: Fonte, focar = true) {
    this.nome = fonte?.nome ?? '';
    this.url = fonte?.url ?? '';
    this.edicao = fonte?.id;
    this.plataforma.set(fonte?.plataforma ?? '');
    if (focar) this.focarCadastro();
  }
  // O atalho de cadastro também permite retomar o preenchimento sem limpar o nome e a URL.
  focarCadastro() {
    const campo = document.getElementById('nome-fonte');
    campo?.focus({ preventScroll: true });
    campo?.scrollIntoView({ block: 'center' });
  }
  // Perguntamos ao servidor qual integração reconhece a URL antes de salvar o cadastro.
  async identificar() {
    const url = this.url.trim();
    this.plataforma.set('');
    if (!url) return;
    try {
      const origem = await this.sessao.api.pedir<{ plataforma: string }>('identificar', 'POST', {
        url,
      });
      // Se a pessoa já digitou outro endereço, a resposta antiga perdeu a validade.
      if (this.url.trim() === url) this.plataforma.set(origem.plataforma);
    } catch (erro) {
      this.sessao.falha(erro);
    }
  }
  // POST cria ou reativa um cadastro. PATCH modifica o site selecionado.
  salvar() {
    const editar = this.edicao !== undefined;
    return this.alterar(
      editar ? 'Site atualizado.' : 'Site cadastrado ou reativado.',
      this.edicao,
      editar ? 'PATCH' : 'POST',
      { nome: this.nome.trim(), url: this.url.trim() },
    );
  }
  // Pedimos confirmação antes de marcar o site como removido no servidor.
  excluir(fonte: Fonte) {
    if (
      confirm(
        'Remover ' + fonte.nome + '? Você poderá recuperar o cadastro sem perder o histórico.',
      )
    )
      void this.alterar('Site removido.', fonte.id, 'DELETE');
  }
  // Todas as alterações passam pelo mesmo tratamento de erros e atualização da lista.
  alterar(mensagem: string, id: number | undefined, metodo: string, dados?: unknown) {
    return this.sessao.acao(async () => {
      await this.sessao.api.pedir(id ? 'fontes/' + id : 'fontes', metodo, dados);
      if (metodo === 'POST' || this.edicao === id) this.editar(undefined, false);
      await this.sessao.resumo();
      this.sessao.revisao.update((n) => n + 1);
      this.sessao.aviso.set(mensagem);
    });
  }
}
