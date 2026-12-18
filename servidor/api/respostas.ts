// Os mesmos cabeçalhos protegem respostas de sucesso e de erro.
const cabecalhos = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'X-Robots-Tag': 'noindex, nofollow',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
};
export function resposta(dados: unknown, status = 200): Response {
  return new Response(JSON.stringify(dados), { status, headers: cabecalhos });
}

export function respostaLimite(): Response {
  return new Response(
    JSON.stringify({ erro: 'Muitas solicitações. Aguarde um minuto e tente novamente.' }),
    { status: 429, headers: { ...cabecalhos, 'Retry-After': '60' } },
  );
}

export async function dentroDoLimite(limite: RateLimit, chave: string): Promise<boolean> {
  try {
    return (await limite.limit({ key: chave })).success;
  } catch (erro) {
    console.error('Falha no limitador de requisições', erro);
    return true;
  }
}

export function compararToken(recebido: string, esperado: string): boolean {
  const recebidoEmBytes = new TextEncoder().encode(recebido);
  const esperadoEmBytes = new TextEncoder().encode(esperado);
  let diferenca = recebidoEmBytes.length ^ esperadoEmBytes.length;
  for (let i = 0; i < Math.max(recebidoEmBytes.length, esperadoEmBytes.length); i++)
    diferenca |= (recebidoEmBytes[i] ?? 0) ^ (esperadoEmBytes[i] ?? 0);
  return diferenca === 0;
}
export async function corpoJson(requisicao: Request): Promise<Record<string, unknown>> {
  if (Number(requisicao.headers.get('content-length') || 0) > 10000)
    throw new Error('Corpo da requisição muito grande.');
  const corpo = await requisicao.text();
  if (corpo.length > 10000) throw new Error('Corpo da requisição muito grande.');
  const valor: unknown = JSON.parse(corpo);
  if (!valor || typeof valor !== 'object' || Array.isArray(valor))
    throw new SyntaxError('Envie um objeto JSON.');
  return valor as Record<string, unknown>;
}

export function horaValida(valor: unknown): valor is string {
  return typeof valor === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(valor);
}
