// Os mesmos cabeçalhos protegem respostas de sucesso e de erro.
// As respostas da API compartilham estas instruções para o navegador.
const cabecalhos = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'X-Robots-Tag': 'noindex, nofollow',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
};
// A interface recebe os dados em JSON e usa o código HTTP para distinguir sucesso e falha.
export function resposta(dados: unknown, status = 200): Response {
  return new Response(JSON.stringify(dados), { status, headers: cabecalhos });
}

// O código 429 orienta a interface a aguardar antes de repetir a ação.
export function respostaLimite(): Response {
  return new Response(
    JSON.stringify({ erro: 'Muitas solicitações. Aguarde um minuto e tente novamente.' }),
    { status: 429, headers: { ...cabecalhos, 'Retry-After': '60' } },
  );
}

// A chave indica qual contador de solicitações deve ser consultado.
export async function dentroDoLimite(limite: RateLimit, chave: string): Promise<boolean> {
  try {
    return (await limite.limit({ key: chave })).success;
  } catch (erro) {
    console.error('Falha no limitador de requisições', erro);
    return true;
  }
}

// Acumulamos as diferenças entre os bytes sem interromper a comparação no primeiro caractere diferente.
export function compararToken(recebido: string, esperado: string): boolean {
  const recebidoEmBytes = new TextEncoder().encode(recebido);
  const esperadoEmBytes = new TextEncoder().encode(esperado);
  let diferenca = recebidoEmBytes.length ^ esperadoEmBytes.length;
  for (let i = 0; i < Math.max(recebidoEmBytes.length, esperadoEmBytes.length); i++)
    diferenca |= (recebidoEmBytes[i] ?? 0) ^ (esperadoEmBytes[i] ?? 0);
  return diferenca === 0;
}
// Conferimos o tamanho declarado e o conteúdo lido, pois o cabeçalho pode estar ausente.
export async function corpoJson(requisicao: Request): Promise<Record<string, unknown>> {
  if (Number(requisicao.headers.get('content-length') || 0) > 10000)
    throw new Error('Corpo da requisição muito grande.');
  const corpo = await requisicao.text();
  if (corpo.length > 10000) throw new Error('Corpo da requisição muito grande.');
  // Um JSON válido também pode ser uma lista ou um número. As rotas esperam um objeto.
  const valor: unknown = JSON.parse(corpo);
  if (!valor || typeof valor !== 'object' || Array.isArray(valor))
    throw new SyntaxError('Envie um objeto JSON.');
  return valor as Record<string, unknown>;
}

// O padrão aceita horas e minutos com dois dígitos no relógio de 24 horas.
export function horaValida(valor: unknown): valor is string {
  return typeof valor === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(valor);
}
