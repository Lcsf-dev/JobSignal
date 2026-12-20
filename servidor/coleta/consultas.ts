// Valida o tamanho, o tipo de resposta e cada salto antes de baixar conteúdo externo.
// Esta função concentra as regras de rede para os sites que retornam texto ou JSON.
export async function obterTexto(
  url: string,
  tipo: 'json' | 'html' = 'json',
  agente = 'JobSignal/1.0 (monitor pessoal de vagas)',
  opcoes: RequestInit = {},
  permitirRedirecionamento = true,
  // Alguns quadros públicos entregam todas as descrições em uma única resposta.
  limite = 1_000_000,
): Promise<string> {
  let endereco = new URL(url);
  const dominioOriginal = endereco.hostname;
  // Aceitamos o domínio inicial e sua variante com ou sem www.
  const dominiosPermitidos = new Set([
    dominioOriginal,
    dominioOriginal.startsWith('www.') ? dominioOriginal.slice(4) : `www.${dominioOriginal}`,
  ]);
  // Seguimos as respostas de redirecionamento uma por vez para validar o destino de cada salto.
  for (let redirecionamentos = 0; redirecionamentos <= 3; redirecionamentos++) {
    const resposta = await fetch(endereco, {
      ...opcoes,
      headers: {
        Accept: tipo === 'json' ? 'application/json' : 'text/html',
        'User-Agent': agente,
        ...opcoes.headers,
      },
      redirect: 'manual',
      signal: AbortSignal.timeout(25000),
    });
    if (resposta.status >= 300 && resposta.status < 400) {
      const destino = resposta.headers.get('location');
      if (!permitirRedirecionamento || !destino || redirecionamentos === 3)
        throw new Error(`Fonte respondeu HTTP ${resposta.status} sem redirecionamento seguro.`);
      // O servidor pode devolver um endereço relativo. Usamos a página atual para completá-lo.
      const proximoEndereco = new URL(destino, endereco);
      if (
        proximoEndereco.protocol !== 'https:' ||
        proximoEndereco.username ||
        proximoEndereco.password ||
        proximoEndereco.port ||
        !dominiosPermitidos.has(proximoEndereco.hostname)
      ) {
        throw new Error(
          'A fonte tentou redirecionar para outro domínio; consulta interrompida por segurança.',
        );
      }
      endereco = proximoEndereco;
      continue;
    }
    // Interrompemos a coleta quando a resposta indica falha ou ausência de conteúdo.
    if (!resposta.ok || resposta.status === 202)
      throw new Error(`Fonte respondeu HTTP ${resposta.status}.`);
    // Conferimos o tamanho antes e depois da leitura porque o servidor pode omitir o cabeçalho.
    const tamanho = Number(resposta.headers.get('content-length') || 0);
    if (tamanho > limite)
      throw new Error(`Resposta maior que ${limite / 1_000_000} MB; fonte precisa de paginação.`);
    const texto = await resposta.text();
    if (texto.length > limite)
      throw new Error(`Resposta maior que ${limite / 1_000_000} MB; fonte precisa de paginação.`);
    return texto;
  }
  throw new Error('A fonte excedeu o limite de redirecionamentos.');
}

// A versão para JSON reutiliza a consulta e converte o texto em dados.
export async function obterJson(url: string): Promise<unknown> {
  return JSON.parse(await obterTexto(url));
}

// Removemos a marcação da página antes de usar o texto no anúncio.
export function textoPlano(valor: unknown): string {
  return String(valor ?? '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;|&#160;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 3000);
}
