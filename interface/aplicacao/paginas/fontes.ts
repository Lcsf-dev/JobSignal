// Identificar a plataforma apenas analisa o endereço. O cadastro só é gravado ao confirmar.
import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Sessao } from '../servicos/sessao';
import { Listagem } from '../servicos/listagem';

import { Paginacao } from '../componentes/paginacao';
import { type Fonte } from '../modelos/dados';
import { data, rotulo } from '../utilitarios/formatacao';

@Component({
  selector: 'js-fontes',
  imports: [FormsModule, Paginacao],
  templateUrl: './fontes.html',
})
export class Fontes {
  sessao = inject(Sessao);
  rotulo = rotulo;
  data = data;
  lista = new Listagem<Fonte>('fontes');
  nome = '';
  url = '';
  edicao?: number;
  plataforma = signal('');
  editar(fonte?: Fonte) {
    this.nome = fonte?.nome ?? '';
    this.url = fonte?.url ?? '';
    this.edicao = fonte?.id;
    this.plataforma.set(fonte?.plataforma ?? '');
    window.scrollTo({ top: 0 });
  }
  async identificar() {
    const url = this.url.trim();
    this.plataforma.set('');
    if (!url) return;
    try {
      const origem = await this.sessao.api.pedir<{ plataforma: string }>('identificar', 'POST', {
        url,
      });
      if (this.url.trim() === url) this.plataforma.set(origem.plataforma);
    } catch (erro) {
      this.sessao.falha(erro);
    }
  }
  salvar() {
    const editar = this.edicao !== undefined;
    return this.alterar(
      editar ? 'Site atualizado.' : 'Site cadastrado ou reativado.',
      this.edicao,
      editar ? 'PATCH' : 'POST',
      { nome: this.nome.trim(), url: this.url.trim() },
    );
  }
  excluir(fonte: Fonte) {
    if (
      confirm(
        'Remover ' + fonte.nome + '? Você poderá recuperar o cadastro sem perder o histórico.',
      )
    )
      void this.alterar('Site removido.', fonte.id, 'DELETE');
  }
  alterar(mensagem: string, id: number | undefined, metodo: string, dados?: unknown) {
    return this.sessao.acao(async () => {
      await this.sessao.api.pedir(id ? 'fontes/' + id : 'fontes', metodo, dados);
      if (metodo === 'POST' || this.edicao === id) this.editar();
      await this.sessao.resumo();
      this.sessao.revisao.update((n) => n + 1);
      this.sessao.aviso.set(mensagem);
    });
  }
}
