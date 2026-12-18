// Verificamos o texto e a conversa com o servidor de e-mail sem enviar mensagens reais.
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  conduzirSessaoSmtp,
  emailValido,
  gmailConfigurado,
  montarMensagem,
} from '../notificacoes/envio-de-mensagens.ts';

// A mensagem precisa preservar tanto os caracteres acentuados quanto o destino original do anúncio.
test('valida e-mail e monta aviso UTF-8 com link original da vaga', () => {
  assert.equal(emailValido('remetente@example.org'), true);
  assert.equal(emailValido('endereço inválido'), false);
  const mensagem = montarMensagem(
    { remetente: 'remetente@example.org', destinatario: 'destino@example.org' },
    [
      {
        id: 1,
        titulo: 'Analista Júnior',
        empresa: 'Exemplo',
        url: 'https://exemplo.com/vaga/1',
        tipo: 'analista_junior',
      },
    ],
  );
  const corpoCodificado = mensagem.split('\r\n\r\n').at(-1)!;
  const corpo = new TextDecoder().decode(
    Uint8Array.from(atob(corpoCodificado), (letra) => letra.charCodeAt(0)),
  );
  assert.match(corpo, /Analista Júnior/);
  assert.match(corpo, /https:\/\/exemplo.com\/vaga\/1/);
  assert.match(mensagem, /From: remetente@example\.org/);
});

// Em vez de uma conexão externa, o teste fornece as respostas que o servidor SMTP enviaria.
test('aceita senha de app e reúne todas as vagas em uma mensagem SMTP', async () => {
  assert.equal(gmailConfigurado({ GMAIL_APP_PASSWORD: 'senha-de-app' }), true);
  // Registramos o que o cliente escreve para conferir a ordem dos comandos e o conteúdo.
  const comandos: string[] = [];
  const codificador = new TextEncoder();
  const respostas =
    [
      '220 Gmail pronto',
      '250-Gmail',
      '250 AUTH LOGIN',
      '334 Usuario',
      '334 Senha',
      '235 Autenticado',
      '250 Remetente aceito',
      '250 Destinatario aceito',
      '354 Envie o corpo',
      '250 2.0.0 Mensagem aceita',
      '221 Ate logo',
    ].join('\r\n') + '\r\n';
  const conexao = {
    opened: Promise.resolve({}),
    readable: new ReadableStream<Uint8Array>({
      // O fluxo de leitura entrega os códigos de resposta simulados ao cliente.
      start(controlador) {
        controlador.enqueue(codificador.encode(respostas));
        controlador.close();
      },
    }),
    writable: new WritableStream<Uint8Array>({
      write(parte) {
        // O fluxo de escrita transforma os bytes de volta em texto para a verificação.
        comandos.push(new TextDecoder().decode(parte));
      },
    }),
  } as Pick<Socket, 'opened' | 'readable' | 'writable'>;
  const preferencias = { remetente: 'remetente@example.org', destinatario: 'destino@example.org' };
  const vagas = Array.from({ length: 3 }, (_, indice) => ({
    id: indice + 1,
    titulo: `Vaga ${indice + 1}`,
    empresa: 'Empresa Exemplo',
    url: `https://exemplo.com/vaga/${indice + 1}`,
    tipo: 'junior',
  }));
  let registroAntesDoEnvio = 0;
  // A função usada em produção recebe a conexão simulada e as vagas de exemplo.
  await conduzirSessaoSmtp(
    conexao,
    preferencias,
    'senha de app',
    montarMensagem(preferencias, vagas),
    async () => {
      registroAntesDoEnvio++;
      assert.equal(comandos.at(-1), 'DATA\r\n');
    },
  );
  assert.equal(registroAntesDoEnvio, 1);
  assert.equal(comandos.filter((comando) => comando === 'DATA\r\n').length, 1);
  assert.equal(comandos[0], 'EHLO jobsignal\r\n');
  assert.equal(comandos[3], `${btoa('senhadeapp')}\r\n`);
  // Decodificamos o corpo para conferir se os anúncios chegaram juntos na mesma mensagem.
  const corpoCodificado = comandos.at(-2)?.split('\r\n\r\n')[1]?.split('\r\n.\r\n')[0] ?? '';
  const corpo = new TextDecoder().decode(
    Uint8Array.from(atob(corpoCodificado), (letra) => letra.charCodeAt(0)),
  );
  for (const vaga of vagas) assert.match(corpo, new RegExp(vaga.url.replaceAll('/', '\\/')));
});
