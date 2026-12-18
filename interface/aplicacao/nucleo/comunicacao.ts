// Cada sessão tem seu próprio cancelador. Uma resposta antiga não pode reabrir o painel.
export class Comunicacao {
  // O controlador permite interromper em conjunto os pedidos de uma sessão.
  private controle = new AbortController();
  private chave = '';
  // Prepara a chave e o controle de cancelamento para o novo acesso.
  iniciar(chave: string) {
    this.encerrar();
    this.controle = new AbortController();
    this.chave = chave;
  }
  // Ao sair, cancelamos os pedidos em andamento e retiramos a chave da memória.
  encerrar() {
    this.controle.abort();
    this.chave = '';
  }
  // O tipo T indica ao TypeScript o formato de resposta esperado por quem chamou a API.
  async pedir<T>(caminho: string, metodo = 'GET', dados?: unknown): Promise<T> {
    const sessao = this.controle.signal;
    const resposta = await fetch('/api/' + caminho, {
      method: metodo,
      body: dados === undefined ? undefined : JSON.stringify(dados),
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + this.chave },
      // Qualquer um dos sinais pode interromper a espera. O teste de e-mail recebe mais tempo.
      signal: AbortSignal.any([
        sessao,
        AbortSignal.timeout(caminho === 'email/testar' ? 35000 : 15000),
      ]),
    });
    const resultado = await resposta.json();
    // Conferimos o cancelamento novamente porque a leitura do JSON também é assíncrona.
    sessao.throwIfAborted();
    if (!resposta.ok)
      throw Object.assign(new Error(resultado.erro ?? 'Falha ao consultar o servidor.'), {
        status: resposta.status,
      });
    return resultado;
  }
}
