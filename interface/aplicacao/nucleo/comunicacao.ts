// Cada sessão tem seu próprio cancelador. Uma resposta antiga não pode reabrir o painel.
export class Comunicacao {
  private controle = new AbortController();
  private chave = '';
  iniciar(chave: string) {
    this.encerrar();
    this.controle = new AbortController();
    this.chave = chave;
  }
  encerrar() {
    this.controle.abort();
    this.chave = '';
  }
  async pedir<T>(caminho: string, metodo = 'GET', dados?: unknown): Promise<T> {
    const sessao = this.controle.signal;
    const resposta = await fetch('/api/' + caminho, {
      method: metodo,
      body: dados === undefined ? undefined : JSON.stringify(dados),
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + this.chave },
      signal: AbortSignal.any([
        sessao,
        AbortSignal.timeout(caminho === 'email/testar' ? 35000 : 15000),
      ]),
    });
    const resultado = await resposta.json();
    sessao.throwIfAborted();
    if (!resposta.ok)
      throw Object.assign(new Error(resultado.erro ?? 'Falha ao consultar o servidor.'), {
        status: resposta.status,
      });
    return resultado;
  }
}
