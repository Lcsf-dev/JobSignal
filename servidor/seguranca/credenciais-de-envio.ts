// Cada senha usa um vetor aleatório novo. A chave fica no servidor e o banco recebe apenas o conteúdo cifrado e o vetor.
import { gmailConfigurado, type SegredosGmail } from '../notificacoes/envio-de-mensagens.ts';

// O ambiente fornece os recursos usados para proteger e recuperar a senha de aplicativo.
interface AmbienteCredenciais extends SegredosGmail {
  DB: D1Database;
  EMAIL_ENCRYPTION_KEY?: string;
}

// Base64 permite guardar bytes em uma coluna de texto. A proteção da senha acontece na criptografia.
function bytesEmBase64(bytes: Uint8Array): string {
  return btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(''));
}

// Para decifrar a senha, convertemos os caracteres de volta aos bytes originais.
function base64EmBytes(texto: string): Uint8Array<ArrayBuffer> {
  const conteudo = atob(texto);
  const bytes = new Uint8Array(new ArrayBuffer(conteudo.length));
  for (let indice = 0; indice < conteudo.length; indice++)
    bytes[indice] = conteudo.charCodeAt(indice);
  return bytes;
}

// O segredo configurado no Worker fornece a chave usada pelas operações de criptografia.
async function chaveDeCriptografia(segredo?: string): Promise<CryptoKey> {
  if (!segredo) throw new Error('Chave de proteção do e-mail não configurada no Worker.');
  const bytes = base64EmBytes(segredo);
  if (bytes.length !== 32) throw new Error('Chave de proteção do e-mail inválida.');
  return crypto.subtle.importKey('raw', bytes, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

// Cada gravação usa um vetor aleatório novo, mesmo quando a pessoa repete a senha.
export async function criptografarSenhaDeApp(
  senha: string,
  segredo: string,
): Promise<{ cifra: string; vetor: string }> {
  const vetor = crypto.getRandomValues(new Uint8Array(12));
  const cifra = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: vetor },
    await chaveDeCriptografia(segredo),
    new TextEncoder().encode(senha),
  );
  return { cifra: bytesEmBase64(new Uint8Array(cifra)), vetor: bytesEmBase64(vetor) };
}

// A leitura precisa da chave correta e do vetor que acompanhou a senha cifrada.
export async function descriptografarSenhaDeApp(
  cifra: string,
  vetor: string,
  segredo: string,
): Promise<string> {
  const bytes = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: base64EmBytes(vetor) },
    await chaveDeCriptografia(segredo),
    base64EmBytes(cifra),
  );
  return new TextDecoder().decode(bytes);
}

// A senha é protegida antes de ser gravada no banco de dados.
export async function salvarSenhaDeApp(
  ambiente: AmbienteCredenciais,
  entrada: string,
): Promise<void> {
  // Uma credencial externa configurada no Worker tem prioridade sobre a edição pelo painel.
  if (gmailConfigurado(ambiente)) throw Error('A credencial de envio é gerenciada no servidor.');
  const senha = entrada.replace(/\s/g, '');
  if (!/^[a-z\d]{16}$/i.test(senha)) throw new Error('A senha de app deve ter 16 caracteres.');
  const protegida = await criptografarSenhaDeApp(senha, ambiente.EMAIL_ENCRYPTION_KEY ?? '');
  await ambiente.DB.prepare(
    `INSERT INTO credencial_email (id, senha_cifrada, vetor_inicializacao)
    VALUES (1, ?, ?) ON CONFLICT(id) DO UPDATE SET senha_cifrada = excluded.senha_cifrada,
    vetor_inicializacao = excluded.vetor_inicializacao, atualizada_em = CURRENT_TIMESTAMP`,
  )
    .bind(protegida.cifra, protegida.vetor)
    .run();
}

// O envio pode usar os segredos do ambiente ou a senha de aplicativo recuperada do banco.
export async function credenciaisGmail(ambiente: AmbienteCredenciais): Promise<SegredosGmail> {
  const segredos = {
    GMAIL_APP_PASSWORD: ambiente.GMAIL_APP_PASSWORD,
    GMAIL_CLIENT_ID: ambiente.GMAIL_CLIENT_ID,
    GMAIL_CLIENT_SECRET: ambiente.GMAIL_CLIENT_SECRET,
    GMAIL_REFRESH_TOKEN: ambiente.GMAIL_REFRESH_TOKEN,
  };
  if (gmailConfigurado(segredos) || !ambiente.EMAIL_ENCRYPTION_KEY) return segredos;
  const registro = await ambiente.DB.prepare(
    'SELECT senha_cifrada, vetor_inicializacao FROM credencial_email WHERE id = 1',
  ).first<{ senha_cifrada: string; vetor_inicializacao: string }>();
  if (!registro) return segredos;
  return {
    ...segredos,
    GMAIL_APP_PASSWORD: await descriptografarSenhaDeApp(
      registro.senha_cifrada,
      registro.vetor_inicializacao,
      ambiente.EMAIL_ENCRYPTION_KEY,
    ),
  };
}

// O painel só precisa saber se existe uma credencial disponível.
export async function emailConfigurado(ambiente: AmbienteCredenciais): Promise<boolean> {
  if (gmailConfigurado(ambiente)) return true;
  if (!ambiente.EMAIL_ENCRYPTION_KEY) return false;
  const registro = await ambiente.DB.prepare(
    'SELECT 1 AS presente FROM credencial_email WHERE id = 1',
  ).first();
  return Boolean(registro);
}
