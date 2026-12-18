// Valida o tamanho, o tipo de resposta e cada salto antes de baixar conteúdo externo.
export async function obterTexto(
  url: string,
  tipo: 'json' | 'html' = 'json',
  agente = 'JobSignal/1.0 (monitor pessoal de vagas)',
  opcoes: RequestInit = {},
  permitirRedirecionamento = true,
): Promise<string> {
  let endereco = new URL(url);
  const dominioOriginal = endereco.hostname;
  const dominiosPermitidos = new Set([
    dominioOriginal,
    dominioOriginal.startsWith('www.') ? dominioOriginal.slice(4) : `www.${dominioOriginal}`,
  ]);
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
    if (!resposta.ok || resposta.status === 202)
      throw new Error(`Fonte respondeu HTTP ${resposta.status}.`);
    const tamanho = Number(resposta.headers.get('content-length') || 0);
    if (tamanho > 1_000_000)
      throw new Error('Resposta maior que 1 MB; fonte precisa de paginação.');
    const texto = await resposta.text();
    if (texto.length > 1_000_000)
      throw new Error('Resposta maior que 1 MB; fonte precisa de paginação.');
    return texto;
  }
  throw new Error('A fonte excedeu o limite de redirecionamentos.');
}

export async function obterJson(url: string): Promise<unknown> {
  return JSON.parse(await obterTexto(url));
}

export function textoPlano(valor: unknown): string {
  return String(valor ?? '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;|&#160;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 3000);
}
