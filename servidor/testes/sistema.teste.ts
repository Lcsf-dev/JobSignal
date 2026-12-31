// Exercita a API real com banco descartável, fila em memória e sem acessar serviços externos.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, readdirSync } from 'node:fs';
import aplicacao, { AgendaJobSignal } from '../entrada.ts';
// Cada cenário recebe sua própria aplicação simulada com banco, fila e limites independentes.
function simular(t) {
  const banco = new DatabaseSync(':memory:');
  // Executamos as migrações na ordem dos arquivos para criar a mesma estrutura esperada pelo servidor.
  for (const arquivo of readdirSync('migracoes')
    .filter((a) => a.endsWith('.sql'))
    .sort())
    banco.exec(readFileSync('migracoes/' + arquivo, 'utf8'));
  // A lista em memória representa mensagens que ainda não foram processadas.
  const fila = [];
  const limite = { limit: async () => ({ success: true }) };
  let consultas = 0;
  banco.exec(
    "UPDATE fontes SET ativa=0; UPDATE configuracao SET email_remetente='teste@example.org',email_destinatario='exemplo@example.org',email_ativo=0",
  );
  // Guardamos a função de rede original para restaurá-la ao encerrar o cenário.
  const anterior = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = anterior;
    banco.close();
  });
  // Este objeto imita os recursos que a Cloudflare fornece ao Worker.
  const ambiente = {
    ACESSO_TOKEN: 'x'.repeat(30),
    LIMITE_API: limite,
    LIMITE_ACOES: limite,
    LIMITE_TENTATIVAS: limite,
    DB: {
      prepare(sql) {
        const comando = banco.prepare(sql);
        let valores = [];
        return {
          bind(...args) {
            valores = args;
            return this;
          },
          first() {
            consultas++;
            return comando.get(...valores);
          },
          all() {
            consultas++;
            return { results: comando.all(...valores) };
          },
          run() {
            consultas++;
            // O limite artificial revela operações que tentam enviar parâmetros demais de uma vez.
            if (valores.length > 100) throw Error('Limite simulado de 100 parâmetros');
            return { meta: comando.run(...valores) };
          },
        };
      },
      // Os comandos em lote usam o mesmo banco temporário para que as alterações possam ser verificadas.
      batch: async (lista) => {
        consultas -= lista.length - 1;
        return lista.map((item) => item.run());
      },
    },
    FILA: { sendBatch: async (itens) => fila.push(...itens) },
  };
  const memoria = new Map();
  let alarme = null;
  const storage = {
    get: async (nome) => memoria.get(nome),
    put: async (nome, valor) => memoria.set(nome, valor),
    setAlarm: async (hora) => {
      alarme = hora;
    },
    deleteAlarm: async () => {
      alarme = null;
    },
    transaction: async (executar) => executar(storage),
  };
  const agenda = new AgendaJobSignal(
    {
      storage,
      blockConcurrencyWhile: async (acao) => acao(),
    },
    ambiente,
  );
  ambiente.AGENDA = {
    idFromName: (nome) => nome,
    get: () => ({ fetch: (url, opcoes) => agenda.fetch(new Request(url, opcoes)) }),
  };
  // O auxiliar envia pedidos à entrada real da API sem abrir uma porta de rede.
  const api = async (rota, method = 'GET', dados) => {
    let r = await aplicacao.fetch(
      new Request('https://exemplo.test/api/' + rota, {
        method,
        headers: { authorization: 'Bearer ' + ambiente.ACESSO_TOKEN },
        body: JSON.stringify(dados),
      }),
      ambiente,
    );
    return [r.status, await r.json()];
  };
  // Retiramos uma mensagem da fila simulada e acompanhamos o processamento pelo Worker.
  const executarTarefa = async () => {
    const item = fila.shift();
    let acao;
    await aplicacao.queue(
      {
        messages: [
          {
            ...item,
            ack() {
              acao = 'confirmada';
            },
            retry() {
              acao = 'repetir';
              fila.push(item);
            },
          },
        ],
      },
      ambiente,
    );
    return acao;
  };
  globalThis.fetch = async () => {
    throw Error('Internet desabilitada para este teste');
  };

  return {
    api,
    ambiente,
    executarTarefa,
    banco,
    fila,
    consultas: () => consultas,
    agenda,
    alarme: () => alarme,
    memoria,
  };
}
import { horariosDevidos } from '../agendamento/horarios.ts';

test('salva todas as combinações da agenda e preserva os horários durante a pausa', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2030-02-10T12:00:00Z') });
  const { api, alarme, agenda, consultas } = simular(t);
  const original = (await api('estado'))[1].configuracao;
  assert.equal(original.manha_ativa, true);
  assert.equal(original.noite_ativa, true);
  const dados = {
    ...original,
    horario_manha: '10:00',
    horario_noite: '22:00',
    email_ativo: false,
    incluir_pcd: false,
    incluir_mulheres: true,
  };
  for (const [manha_ativa, noite_ativa, pausado, hora] of [
    [true, true, false, '10:00'],
    [false, true, false, '22:00'],
    [true, false, false, '10:00'],
    [false, false, false, null],
    [false, true, true, null],
    [false, true, false, '22:00'],
  ]) {
    const corpo = { ...dados, manha_ativa, noite_ativa, pausado };
    assert.equal((await api('configuracao', 'PUT', corpo))[0], 200);
    const painel = (await api('estado'))[1];
    assert.equal(painel.configuracao.manha_ativa, manha_ativa);
    assert.equal(painel.configuracao.noite_ativa, noite_ativa);
    assert.equal(painel.configuracao.horario_manha, '10:00');
    assert.equal(painel.configuracao.horario_noite, '22:00');
    assert.equal(painel.proximaBusca, hora ? '2030-02-10 ' + hora : null);
    assert.equal(alarme(), hora ? Date.parse('2030-02-10T' + hora + ':00-03:00') : null);
    const antes = consultas();
    await agenda.alarm();
    assert.equal(consultas(), antes);
  }
  assert.equal(
    (await api('configuracao', 'PUT', { ...dados, pausado: false, horario_noite: '10:00' }))[0],
    400,
  );
  assert.equal(
    (await api('configuracao', 'PUT', { ...dados, pausado: false, noite_ativa: 'sim' }))[0],
    400,
  );
});

test('alarme executa só o segundo horário, não duplica e cancela a revisão ao concluir', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2030-02-10T12:00:00Z') });
  const { banco, api, alarme, agenda, fila, executarTarefa, consultas } = simular(t);
  banco.exec("UPDATE configuracao SET manha_ativa=0, horario_noite='22:00'");
  await api('fontes', 'POST', apinfo);
  await api('estado');
  t.mock.timers.setTime(Date.parse('2030-02-10T13:00:00Z'));
  await agenda.alarm();
  assert.equal(fila.length, 0);
  t.mock.timers.setTime(alarme());
  await agenda.alarm();
  assert.equal(fila.length, 1);
  const execucao = banco.prepare('SELECT id,chave FROM execucoes').get();
  assert.equal(execucao.chave, '2030-02-10:2:22:00');
  const antes = consultas();
  const progresso = await api('execucoes/' + execucao.id + '/progresso');
  assert.equal(progresso[1].id, execucao.id);
  assert.equal(consultas() - antes, 1);
  await agenda.alarm();
  assert.equal(fila.length, 1);
  banco.exec('UPDATE fontes SET ativa=0');
  assert.equal(await executarTarefa(), 'confirmada');
  assert.equal(alarme(), Date.parse('2030-02-11T22:00:00-03:00'));
  assert.equal((await api('execucoes/progresso'))[1].estado, 'concluida');
});

test('o alarme preserva tentativas de e-mail pendentes e para ao atingir o limite', async (t) => {
  const { api, banco, alarme, ambiente } = simular(t);
  ambiente.GMAIL_APP_PASSWORD = 'senha-ficticia';
  banco.exec(`UPDATE configuracao SET pausado=1,email_ativo=1;
    INSERT INTO execucoes (chave, prevista_em, estado, email_estado, email_tentativas, email_tentado_em)
    VALUES ('manual:1', CURRENT_TIMESTAMP, 'concluida', 'erro', 2, CURRENT_TIMESTAMP)`);
  const dados = (await api('estado'))[1].configuracao;
  assert.ok(alarme());
  banco.exec('UPDATE execucoes SET email_tentativas=3');
  const [status] = await api('configuracao', 'PUT', {
    ...dados,
    pausado: true,
    incluir_pcd: false,
    incluir_mulheres: false,
    email_ativo: true,
  });
  assert.equal(status, 200);
  assert.equal(alarme(), null);
});

test('a pausa permite busca manual e recuperação de mensagens perdidas sem acordar depois', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2030-02-10T12:00:00Z') });
  const { banco, api, alarme, agenda, fila, executarTarefa } = simular(t);
  banco.exec('UPDATE configuracao SET pausado=1');
  await api('fontes', 'POST', apinfo);
  assert.equal((await api('executar', 'POST'))[0], 202);
  assert.ok(alarme());
  fila.length = 0;
  banco.exec("UPDATE tarefas SET enfileirada_em=datetime('now','-25 minutes')");
  t.mock.timers.setTime(alarme());
  await agenda.alarm();
  assert.equal(fila.length, 1);
  banco.exec('UPDATE fontes SET ativa=0');
  await executarTarefa();
  assert.equal(alarme(), null);
});
import { classificar } from '../classificacao/classificador.ts';
import { coletarVagas } from '../coleta/fontes.ts';
import { identificarOrigem } from '../coleta/origem.ts';

// Simulamos a virada do dia e uma alteração nas preferências para testar os limites da agenda.
test('recupera o agendamento de ontem sem retroagir após uma edição', () => {
  const config = {
    horario_manha: '10:00',
    horario_noite: '23:58',
    atualizado_em: '2026-12-10 12:00:00',
    pausado: 0,
  };
  const instante = new Date('2026-12-19T03:00:00Z');
  assert.deepEqual([...horariosDevidos(config, instante).values()], ['2026-12-18 23:58']);
  config.atualizado_em = '2026-12-19 02:59:00';
  assert.equal(horariosDevidos(config, instante).size, 0);
});
// O endereço serve de entrada para os testes de cadastro e de limite de uso do navegador.
const apinfo = { nome: 'APInfo', url: 'https://www.apinfo.com/apinfo/inc/list4.cfm' };

test('o relógio retira vagas vencidas mesmo com a busca pausada e preserva prazos desconhecidos', async (t) => {
  const { banco, ambiente, fila, api } = simular(t);
  banco.exec('UPDATE configuracao SET pausado=1');
  for (const [id, prazo] of [
    ['1', '2000-01-01T00:00:00.000Z'],
    ['2', null],
  ]) {
    banco
      .prepare(
        `INSERT INTO vagas(fonte_id,id_externo,titulo,empresa,url,classificacao,motivo,inscricoes_ate)
      SELECT id,?,'Estágio em TI',nome,url || 'jobs/' || ?,'elegivel','Teste',?
      FROM fontes WHERE identificador='asaas'`,
      )
      .run(id, id, prazo);
  }
  await aplicacao.scheduled({ scheduledTime: Date.now() }, ambiente);
  assert.equal(fila.length, 0);
  assert.deepEqual(
    (await api('vagas'))[1].map((v) => v.id_externo),
    ['2'],
  );
  assert.deepEqual(
    (await api('vagas?encerradas=1'))[1].map((v) => v.id_externo),
    ['1'],
  );
});

test('os novos quadros integram fila, filtros, prazos e histórico sem encerrar vagas após erro', async (t) => {
  const { banco, api, executarTarefa } = simular(t);
  banco.exec("UPDATE fontes SET ativa=1 WHERE identificador='quintoandar'");
  const alias = await api('fontes', 'POST', {
    nome: 'Doctoralia',
    url: 'https://jobs.ashbyhq.com/doctoralia-brasil/',
  });
  assert.equal(alias[0], 409);
  // Um endereço alternativo cadastrado antes da integração também não deve criar outra tarefa.
  banco.exec(`INSERT INTO fontes(nome,url,plataforma,ativa,estado)
    VALUES('Doctoralia','https://jobs.ashbyhq.com/doctoralia-brasil','pendente',0,'integracao_pendente')`);
  let estado = 'normal';
  globalThis.fetch = async () => {
    if (estado === 'falha') return new Response('Limite', { status: 429 });
    const jobs =
      estado === 'vazio'
        ? []
        : [1, 2, 3].map((id) => ({
            id,
            absolute_url:
              'https://job-boards.greenhouse.io/quintoandar/jobs/' + id + '?utm_source=teste',
            title: 'Analista de Sistemas Junior',
            content: 'Requisitos: desenvolvimento com SQL e Java. Benefícios: Bolsa de R$ 1.600,00',
            metadata: [{ name: 'Tipo de contrato', value: 'CLT' }],
            application_deadline: id === 3 ? '2000-01-01' : '2099-12-31',
            location: { name: id === 2 ? 'Híbrido · RJ' : 'Remoto · Brasil' },
          }));
    return Response.json({ jobs, meta: { total: jobs.length } });
  };
  let momento = Date.now();
  t.mock.method(Date, 'now', () => ++momento);
  const buscar = async () => {
    assert.equal((await api('executar', 'POST'))[0], 202);
    assert.equal(await executarTarefa(), 'confirmada');
  };
  await buscar();
  const inicial = (await api('vagas'))[1];
  assert.equal(banco.prepare("SELECT ativa FROM fontes WHERE nome='Doctoralia'").get().ativa, 0);
  assert.equal(inicial.length, 1);
  assert.equal(inicial[0].contratacao, 'CLT');
  assert.equal(inicial[0].tecnologias, 'SQL, Java');
  assert.equal(inicial[0].remuneracao, 'R$ 1.600,00');
  assert.ok(inicial[0].requisitos.includes('desenvolvimento'));
  assert.ok(inicial[0].descricao.includes('Benefícios'));
  assert.equal(inicial[0].inscricoes_ate, '2100-01-01T02:59:59.000Z');
  assert.equal(inicial[0].url, 'https://job-boards.greenhouse.io/quintoandar/jobs/1');
  banco
    .prepare('UPDATE configuracao SET perfil=?')
    .run(JSON.stringify({ modalidades: ['remoto', 'hibrido'], estados: ['RJ'], noturnas: false }));
  await buscar();
  assert.deepEqual(
    (await api('vagas?ordem=modalidade'))[1].map((v) => v.modalidade),
    ['remoto', 'hibrido'],
  );
  assert.equal(banco.prepare('SELECT count(*) n FROM vagas').get().n, 3);
  estado = 'falha';
  assert.equal((await api('executar', 'POST'))[0], 202);
  assert.equal(await executarTarefa(), 'repetir');
  assert.equal(await executarTarefa(), 'confirmada');
  assert.match(
    banco.prepare("SELECT ultimo_erro FROM fontes WHERE identificador='quintoandar'").get()
      .ultimo_erro,
    /429/,
  );
  assert.equal(banco.prepare('SELECT max(ausencias) n FROM vagas').get().n, 0);
  estado = 'vazio';
  await buscar();
  assert.equal((await api('vagas'))[1].length, 2);
  await buscar();
  assert.equal((await api('vagas'))[1].length, 0);
});

// Simulamos o cadastro antes e depois da migração, sem consultar os portais ou enviar mensagens.
for (const quantidade of [42, 52]) {
  test(`uma busca coloca todas as ${quantidade} fontes ativas na fila uma única vez`, async (t) => {
    const { api, banco, fila } = simular(t);
    banco.exec('UPDATE fontes SET ativa=1');
    const total = banco.prepare('SELECT count(*) AS n FROM fontes').get().n;
    for (let i = total; i < quantidade; i++) {
      banco
        .prepare(
          "INSERT INTO fontes(nome,url,plataforma,ativa,estado) VALUES('Empresa',?,'lever',1,'ativa')",
        )
        .run('https://jobs.lever.co/empresa' + i);
    }
    assert.equal((await api('executar', 'POST'))[0], 202);
    assert.equal(fila.length, quantidade);
    assert.equal(new Set(fila.map((item) => item.body.tarefaId)).size, quantidade);
    assert.equal(
      banco.prepare("SELECT count(*) AS n FROM tarefas WHERE estado='enfileirada'").get().n,
      quantidade,
    );
  });
}
// O ID muda quando uma migração inclui empresas antes dos dados deste teste.
function idApinfo(banco: DatabaseSync) {
  return banco.prepare('SELECT id FROM fontes WHERE url=?').get(apinfo.url)?.id;
}
// Exercitamos a proteção da API e o reaproveitamento de uma fonte removida.
test('bloqueia o acesso sem chave e permite reativar a mesma fonte', async (t) => {
  const { api, ambiente, banco } = simular(t);
  assert.equal(
    (await aplicacao.fetch(new Request('https://exemplo.test/api/estado'), ambiente)).status,
    401,
  );
  assert.equal((await api('fontes', 'POST', apinfo))[0], 201);
  assert.equal((await api('fontes', 'POST', apinfo))[0], 409);
  const id = idApinfo(banco);
  await api('fontes/' + id, 'DELETE');
  assert.equal((await api('fontes?nome=APInfo'))[1].length, 0);
  assert.equal((await api('fontes', 'POST', apinfo))[0], 201);
  assert.equal(banco.prepare('SELECT ativa FROM fontes WHERE id=?').get(id).ativa, 1);
});
// A mesma oportunidade pode passar a atender ao perfil sem receber outro ID no histórico.
test('uma nova busca relê as preferências e conserva a candidatura e a data de publicação', async (t) => {
  const { banco, api, executarTarefa } = simular(t);
  banco.exec("UPDATE fontes SET ativa=1 WHERE identificador='stone'");
  let publicada = '2026-12-05T12:00:00Z';
  globalThis.fetch = async () =>
    Response.json({
      jobs: [
        {
          id: 123,
          title: 'Desenvolvimento Full Stack Pleno',
          location: { name: 'Híbrido · Rio de Janeiro · Brasil' },
          first_published: publicada,
          absolute_url: 'https://job-boards.greenhouse.io/stone/jobs/123',
        },
      ],
      meta: { total: 1 },
    });
  const pesquisar = async (tipos: string[], modalidades: string[], estados: string[]) => {
    banco
      .prepare('UPDATE configuracao SET tipos=?,perfil=?')
      .run(JSON.stringify(tipos), JSON.stringify({ modalidades, estados, noturnas: false }));
    assert.equal((await api('executar', 'POST'))[0], 202);
    assert.equal(await executarTarefa(), 'confirmada');
    return banco.prepare("SELECT * FROM vagas WHERE id_externo='123'").get();
  };
  const primeira = await pesquisar(['junior'], ['remoto'], []);
  assert.equal(primeira.classificacao, 'descartada');
  assert.equal((await pesquisar(['pleno'], ['hibrido'], ['SP'])).classificacao, 'descartada');
  const compativel = await pesquisar(['pleno'], ['hibrido'], ['RJ']);
  assert.equal(compativel.classificacao, 'elegivel');
  assert.equal(
    (await api('vagas/' + compativel.id, 'PATCH', { acompanhamento: 'candidatura' }))[0],
    200,
  );
  publicada = '';
  const ultima = await pesquisar(['junior'], ['presencial'], ['SP']);
  assert.equal(ultima.id, primeira.id);
  assert.equal(ultima.publicada_em, '2026-12-05T12:00:00.000Z');
  assert.equal(ultima.acompanhamento, 'candidatura');
  assert.ok(ultima.arquivada_em);
  assert.equal(banco.prepare('SELECT count(*) n FROM vagas').get().n, 1);
});

test('Nerdin usa o perfil da fila e reavalia o mesmo anúncio sem perder o acompanhamento', async (t) => {
  const { banco, api, executarTarefa } = simular(t);
  banco.exec(`INSERT INTO fontes(nome,url,plataforma,ativa,estado)
    VALUES('Nerdin','https://www.nerdin.com.br/vagas.php?Cargo=suporte','nerdin',1,'ativa')`);
  globalThis.fetch = async (url) => {
    if (url.pathname === '/vagas.php')
      return new Response(
        [1, 2, 3]
          .map(
            (id) => `<div class="vaga-card" data-href="vaga_emprego/vaga-suporte-${id}.php">
       <h3 class="vaga-titulo">Analista de Suporte Júnior</h3>
       <p class="vaga-resumo-linha">${['Home Office', 'Híbrido', 'CLT'][id - 1]}</p>
       <div class="vaga-meta-extra">Sistemas</div></div>`,
          )
          .join(''),
      );
    const id = Number(url.pathname.match(/-(\d+)\.php/)[1]);
    const modelo = ['Home Office', 'Híbrido', 'Presencial'][id - 1];
    const dados = {
      '@type': 'JobPosting',
      identifier: { value: id },
      datePosted: '2026-12-10',
      jobLocation: { address: { addressRegion: 'RJ', addressCountry: 'BR' } },
      description: id === 3 ? 'Turno noturno' : 'Suporte técnico',
    };
    return new Response(`<span class="vaga-destaque-item"><i></i><span>${modelo}</span></span>
    <script type="application/ld+json">${JSON.stringify(dados)}</script>`);
  };
  const buscar = async (modalidades: string[], estados: string[], noturnas = false) => {
    banco
      .prepare('UPDATE configuracao SET perfil=?, atualizado_em=CURRENT_TIMESTAMP')
      .run(JSON.stringify({ modalidades, estados, noturnas }));
    assert.equal((await api('executar', 'POST'))[0], 202);
    assert.equal(await executarTarefa(), 'confirmada');
    return banco
      .prepare("SELECT id_externo FROM vagas WHERE classificacao='elegivel' ORDER BY id_externo")
      .all()
      .map((v) => v.id_externo);
  };
  assert.deepEqual(await buscar(['remoto'], ['SP']), ['1']);
  banco.exec("UPDATE vagas SET acompanhamento='interesse' WHERE id_externo='1'");
  assert.deepEqual(await buscar(['hibrido', 'presencial'], ['SP']), []);
  assert.deepEqual(await buscar(['hibrido', 'presencial'], ['RJ']), ['2', '3']);
  assert.deepEqual(await buscar(['remoto', 'hibrido', 'presencial'], ['RJ'], true), ['3']);
  assert.deepEqual(await buscar(['remoto', 'hibrido', 'presencial'], []), ['1', '2', '3']);
  assert.equal(
    banco.prepare("SELECT acompanhamento FROM vagas WHERE id_externo='1'").get().acompanhamento,
    'interesse',
  );
});

// O primeiro grupo indica como terminou o filtro. Só o segundo contém as vagas filtradas.
function respostaApinfo(estado: string, cartoes: string[] = []) {
  return Response.json({
    success: true,
    result: [
      { results: [{ attributes: [{ name: 'data-estado', value: estado }] }] },
      { results: cartoes.map((html) => ({ html })) },
    ],
  });
}

test('APInfo grava a vaga filtrada e preserva os dados quando o portal limita a leitura', async (t) => {
  const { api, ambiente, executarTarefa, banco, fila } = simular(t);
  await api('fontes', 'POST', apinfo);
  const cartao =
    '<div class="cargo">Analista Júnior</div><p>Home Office</p><a href="/apinfo/inc/enviecv.cfm?codvaga=123">Candidatar</a>';
  ambiente.BROWSER = {
    quickAction: async (acao, opcoes) => {
      assert.equal(acao, 'scrape');
      assert.equal(opcoes.waitForSelector.selector, '#jobsignal-apinfo');
      assert.match(opcoes.elements[1].selector, /^#jobsignal-apinfo /);
      assert.doesNotMatch(opcoes.addScriptTag[0].content, /requestSubmit/);
      return respostaApinfo('pronto', [cartao]);
    },
  };
  assert.equal((await api('executar?fonte=' + idApinfo(banco), 'POST'))[0], 202);
  assert.equal(await executarTarefa(), 'confirmada');
  const anterior = banco.prepare('SELECT * FROM vagas WHERE fonte_id=?').get(idApinfo(banco));
  assert.equal(anterior.id_externo, '123');
  assert.equal(anterior.modalidade, 'remoto');

  // Simulamos outra rodada sem aguardar o intervalo real do navegador.
  banco.exec('UPDATE browser_run_rate_limit SET proxima_chamada_em=0');
  ambiente.BROWSER.quickAction = async () => respostaApinfo('limite');
  assert.equal((await api('executar?fonte=' + idApinfo(banco), 'POST'))[0], 202);
  assert.equal(await executarTarefa(), 'confirmada');
  assert.equal(fila.length, 0);
  const tarefa = banco.prepare('SELECT * FROM tarefas ORDER BY id DESC LIMIT 1').get();
  assert.equal(tarefa.estado, 'erro_final');
  assert.equal(tarefa.tentativas, 1);
  assert.match(tarefa.erro, /limite temporário/);
  assert.deepEqual(
    banco.prepare('SELECT * FROM vagas WHERE fonte_id=?').get(idApinfo(banco)),
    anterior,
  );
  assert.equal(
    banco.prepare('SELECT total_vagas FROM fontes WHERE id=?').get(idApinfo(banco)).total_vagas,
    1,
  );
});

test('APInfo diferencia resultado vazio, página incompleta e recarga do navegador', async () => {
  const consultar = (resposta: Response) =>
    coletarVagas(
      identificarOrigem(apinfo.url),
      apinfo.nome,
      { quickAction: async () => resposta },
      async () => {},
    );
  assert.deepEqual(await consultar(respostaApinfo('vazio')), []);
  await assert.rejects(consultar(respostaApinfo('formulario')), /formulário/);
  await assert.rejects(consultar(respostaApinfo('http-403')), /restringiu/);
  await assert.rejects(consultar(respostaApinfo('http-429')), /limite temporário/);
  await assert.rejects(consultar(respostaApinfo('pronto', ['<p>Sem link</p>'])), /título e link/);
  await assert.rejects(consultar(respostaApinfo('formato')), /não foi possível confirmar/);
  await assert.rejects(
    consultar(new Response('The execution context was destroyed', { status: 422 })),
    /recarregou/,
  );
});

// Uma falha definitiva precisa liberar a próxima execução, inclusive se a agenda estiver pausada.
test('a cota esgotada termina a busca e libera a próxima, inclusive em pausa', async (t) => {
  const { api, ambiente, executarTarefa, banco, fila } = simular(t);
  banco.exec('UPDATE configuracao SET pausado=1');
  await api('fontes', 'POST', apinfo);
  ambiente.BROWSER = {
    quickAction: async () => new Response('Browser time limit exceeded for today', { status: 429 }),
  };
  assert.equal((await api('executar?fonte=' + idApinfo(banco), 'POST'))[0], 202);
  assert.equal(await executarTarefa(), 'confirmada');
  assert.equal(fila.length, 0);
  const estado = (await api('estado'))[1];
  assert.equal(estado.ultimaExecucao.estado, 'concluida');
  assert.equal(estado.ultimaExecucao.erros, 1);
  assert.equal((await api('executar', 'POST'))[0], 202);
});
// O volume de 101 vagas ultrapassa um lote e ajuda a detectar repetições entre páginas.
test('grava 101 vagas em lotes, envia uma mensagem e pagina sem repetir', async (t) => {
  const { api, ambiente, executarTarefa, banco, consultas } = simular(t);
  banco.exec('UPDATE configuracao SET email_ativo=1');
  Object.assign(ambiente, {
    GMAIL_CLIENT_ID: 'x',
    GMAIL_CLIENT_SECRET: 'x',
    GMAIL_REFRESH_TOKEN: 'x',
  });
  await api('fontes', 'POST', { nome: 'Teste', url: 'https://jobs.lever.co/exemplo' });
  let total = 101,
    envios = 0;
  globalThis.fetch = async (entrada) => {
    const url = new URL(entrada);
    if (url.hostname === 'oauth2.googleapis.com')
      return Response.json({ access_token: 'simulado' });
    if (url.hostname === 'gmail.googleapis.com') {
      envios++;
      return Response.json({ id: 'simulado' });
    }
    assert.equal(url.hostname, 'api.lever.co');
    const inicio = Number(url.searchParams.get('skip'));
    return Response.json(
      Array.from({ length: Math.min(20, Math.max(0, total - inicio)) }, (_, i) => ({
        id: String(inicio + i),
        text: 'Desenvolvedor Junior',
        hostedUrl: 'https://example.org/' + (inicio + i),
        workplaceType: 'remote',
        categories: { location: 'Brazil' },
      })),
    );
  };
  async function buscar() {
    assert.equal((await api('executar', 'POST'))[0], 202);
    const inicio = consultas();
    assert.equal(await executarTarefa(), 'confirmada');
    assert.ok(consultas() - inicio < 50);
  }
  await buscar();
  assert.equal(envios, 1);
  assert.equal(banco.prepare('select count(notificada_em) as total from vagas').get().total, 101);
  const primeira = (await api('vagas?tamanho=100'))[1];
  assert.equal(primeira.length, 101);
  assert.equal((await api('vagas?pagina=1&tamanho=100'))[1][0].id, primeira[100].id);
  await api('vagas/1', 'PATCH', { acompanhamento: 'candidatura' });
  await buscar();
  assert.equal(envios, 1);
  assert.equal((await api('vagas?arquivadas=1'))[1].length, 1);
  await api('vagas/1', 'PATCH', { acompanhamento: 'novo' });
  assert.equal((await api('estado'))[1].vagasElegiveis, 101);
  assert.equal((await api('estado'))[1].novas, 100);
  total = 0;
  await buscar();
  assert.equal((await api('estado'))[1].vagasElegiveis, 101);
  await buscar();
  assert.equal((await api('estado'))[1].vagasElegiveis, 0);
  total = 1;
  await buscar();
  assert.equal((await api('estado'))[1].vagasElegiveis, 1);
  assert.equal(envios, 1);
});
// Os exemplos contêm palavras ambíguas que isoladamente poderiam causar aprovações indevidas.
test('evita aprovar vendas, modalidade híbrida, negação e domínio brasileiro', () => {
  for (const [titulo, localidade, descricao] of [
    ['Programa Trainee de Vendas', 'Remoto Brasil', ''],
    ['Desenvolvedor Júnior', 'Brasil', 'Não oferecemos trabalho remoto.'],
    ['Analista de Sistemas Júnior', 'Hybrid Brazil', 'Equipe de trabalho remoto'],
    ['Desenvolvedor Junior', 'Remoto', 'Contato via exemplo.com.br'],
  ]) {
    assert.notEqual(
      classificar({ titulo, localidade, descricao }, ['analista_junior', 'junior', 'trainee'])
        .classificacao,
      'elegivel',
    );
  }
});
// A seleção de detalhes precisa reconhecer a forma escrita do cargo de estágio.
test('Recrut.ai consulta detalhes de estagiário', async (t) => {
  simular(t);
  globalThis.fetch = async (entrada) =>
    String(entrada).includes('public-jobs')
      ? Response.json({
          html: '<h5><span>ABC123</span>Estagiário de TI</h5><a href="/job/ABC123">VER OPORTUNIDADE</a>',
        })
      : new Response('Descrição da Vaga Remoto Brasil');
  assert.equal(
    (await coletarVagas(identificarOrigem('https://datum.jobs.recrut.ai/'), 'Teste')).length,
    1,
  );
});

// Usamos o mesmo perfil para observar a diferença entre trabalho remoto e presença física.
test('o perfil mantém remoto nacional e aplica UFs a presencial e híbrido', () => {
  const perfil = {
    modalidades: ['remoto', 'hibrido', 'presencial'],
    estados: ['RJ', 'SP'],
    noturnas: false,
  };
  function analisar(titulo, localidade, descricao = 'Desenvolvimento de software no Brasil') {
    return classificar(
      { titulo, localidade, descricao },
      ['pleno', 'senior', 'lider_tecnico'],
      undefined,
      perfil,
    );
  }
  assert.equal(analisar('Desenvolvedora Plena', 'Remoto · Minas Gerais').classificacao, 'elegivel');
  assert.equal(
    analisar('Desenvolvedor Sênior', 'Híbrido · Minas Gerais').classificacao,
    'descartada',
  );
  assert.equal(analisar('Desenvolvedor SR', 'Híbrido · Rio de Janeiro').classificacao, 'elegivel');
  assert.equal(analisar('Tech Lead', 'Presencial · SP').classificacao, 'elegivel');
  assert.equal(analisar('Líder Técnico', 'Presencial · Brasil').classificacao, 'pendente');
  assert.equal(analisar('Tech Lead', 'Presencial · BA').classificacao, 'descartada');
  perfil.noturnas = true;
  assert.equal(analisar('Analista de TI Pleno', 'Remoto · Brasil').classificacao, 'pendente');
  assert.equal(
    analisar('Analista de TI Pleno', 'Remoto · Brasil', 'Trabalho no turno noturno').classificacao,
    'elegivel',
  );
});
// Verificamos o resultado devolvido pela API depois de combinar os filtros na mesma consulta.
test('a API filtra modalidade, nível e turno, sem excluir remotas pela UF', async (t) => {
  const { api, banco } = simular(t);
  const configuracao = (await api('estado'))[1].configuracao;
  const dados = {
    ...configuracao,
    pausado: false,
    email_ativo: false,
    incluir_pcd: false,
    incluir_mulheres: true,
    tipos: ['pleno', 'senior', 'lider_tecnico'],
    perfil: { modalidades: ['remoto', 'presencial'], estados: ['SP'], noturnas: true },
  };
  assert.equal((await api('configuracao', 'PUT', dados))[0], 200);
  assert.deepEqual((await api('estado'))[1].configuracao.perfil, dados.perfil);
  assert.equal(
    (
      await api('configuracao', 'PUT', { ...dados, perfil: { ...dados.perfil, estados: ['ZZ'] } })
    )[0],
    400,
  );
  for (const [id, modalidade, uf] of [
    [1, 'remoto', 'MG'],
    [2, 'presencial', 'SP'],
    [3, 'presencial', 'MG'],
  ]) {
    banco
      .prepare(
        "INSERT INTO vagas(fonte_id,id_externo,titulo,empresa,url,tipo,classificacao,motivo,modalidade,estados,noturna) VALUES(1,?,'Tech Lead','Exemplo',?,'lider_tecnico','elegivel','Teste',?,?,1)",
      )
      .run(String(id), 'https://example.org/' + id, modalidade, uf);
  }
  assert.equal((await api('vagas?tipo=lider_tecnico&noturna=1&uf=SP'))[1].length, 2);
  assert.equal((await api('vagas?modalidade=presencial&uf=SP'))[1][0].id, 2);
  assert.equal((await api('vagas?tipo=senior'))[1].length, 0);
});

// Duas fontes podem apontar para o mesmo endereço. O painel indica a repetição e o resumo evita duplicá-la.
test('links iguais em fontes diferentes são sinalizados e enviados uma única vez', async (t) => {
  const { api, ambiente, banco, executarTarefa } = simular(t);
  banco.exec('UPDATE configuracao SET email_ativo=1');
  Object.assign(ambiente, {
    GMAIL_CLIENT_ID: 'teste',
    GMAIL_CLIENT_SECRET: 'teste',
    GMAIL_REFRESH_TOKEN: 'teste',
  });
  await api('fontes', 'POST', { nome: 'Exemplo', url: 'https://jobs.lever.co/exemplo' });
  banco.exec(
    "INSERT INTO vagas(fonte_id,id_externo,titulo,empresa,url,classificacao,motivo) VALUES(1,'1','Dev Junior','Modelo','https://example.org/vaga','elegivel','Teste')",
  );
  let envios = 0;
  globalThis.fetch = async (entrada) => {
    const url = new URL(entrada);
    if (url.hostname === 'oauth2.googleapis.com')
      return Response.json({ access_token: 'simulado' });
    if (url.hostname === 'gmail.googleapis.com') {
      envios++;
      return Response.json({ id: 'simulado' });
    }
    return Response.json([
      {
        id: '2',
        text: 'Desenvolvedor Junior',
        hostedUrl: 'https://example.org/vaga',
        workplaceType: 'remote',
        categories: { location: 'Brazil' },
      },
    ]);
  };
  for (let i = 0; i < 2; i++) {
    await api('executar', 'POST');
    await executarTarefa();
  }
  assert.equal(envios, 1);
  assert.equal((await api('vagas'))[1][0].repeticoes, 1);
  assert.equal(
    banco.prepare('select sum(email_total_vagas) as total from execucoes').get().total,
    1,
  );
});
// A escolha do perfil deve chegar à integração que decide quais páginas de detalhes abrir.
test('os níveis do perfil chegam à seleção de detalhes da Recrut.ai', async (t) => {
  simular(t);
  globalThis.fetch = async (entrada) =>
    String(entrada).includes('public-jobs')
      ? Response.json({
          html: '<h5><span>ABC123</span>Tech Lead</h5><a href="/job/ABC123">VER OPORTUNIDADE</a>',
        })
      : new Response('Descrição da Vaga Remoto Brasil');
  const origem = identificarOrigem('https://datum.jobs.recrut.ai/');
  assert.equal(
    (await coletarVagas(origem, 'Teste', undefined, undefined, ['lider_tecnico'])).length,
    1,
  );
});

test('Capgemini usa o portal após 403 sem duplicar vagas nem contar ausências', async (t) => {
  const { api, banco, executarTarefa } = simular(t);
  const url = 'https://www.capgemini.com/br-pt/carreira/busca-de-vagas/';
  assert.equal((await api('fontes', 'POST', { nome: 'CAP', url }))[0], 201);
  const fonte = banco.prepare("SELECT id FROM fontes WHERE plataforma='capgemini'").get().id;
  const consultar = async () => {
    assert.equal((await api('executar?fonte=' + fonte, 'POST'))[0], 202);
    assert.equal(await executarTarefa(), 'confirmada');
  };
  const anuncio = (id: number) => ({
    id: 'api-' + id,
    title: 'Desenvolvedor Júnior',
    country_code: 'pt-br',
    apply_job_url: 'https://careers.capgemini.com/job/Outro-titulo/' + id + '/?origem=site',
    location: 'Barueri',
    description_stripped: 'Software remoto.',
  });
  globalThis.fetch = async () => Response.json({ count: 2, data: [anuncio(1), anuncio(2)] });
  await consultar();
  banco
    .prepare("UPDATE vagas SET acompanhamento='interesse' WHERE fonte_id=? AND id_externo='api-1'")
    .run(fonte);
  const chamadas: string[] = [];
  globalThis.fetch = async (entrada) => {
    const endereco = new URL(String(entrada));
    if (endereco.hostname === 'cg-jobstream-api.azurewebsites.net')
      return new Response(null, { status: 403 });
    assert.equal(endereco.hostname, 'careers.capgemini.com');
    if (endereco.pathname.startsWith('/job/'))
      return new Response('<span itemprop="description">Software remoto.</span>');
    assert.equal(endereco.searchParams.get('optionsFacetsDD_country'), 'BR');
    const idioma = endereco.searchParams.get('locale');
    const inicio = Number(endereco.searchParams.get('startrow'));
    chamadas.push(idioma + '-' + inicio);
    const faixa =
      idioma !== 'pt_BR'
        ? 'Results 1 to 1 of 1'
        : inicio
          ? 'resultados 2 a 2 de 2'
          : 'resultados 1 a 1 de 2';
    const id = idioma === 'en_GB' ? 4 : idioma === 'en_US' || inicio ? 3 : 1;
    return new Response(
      '<table id="searchresults" aria-label="' +
        faixa +
        '"><tr class="data-row"><td><a href="/job/Cargo/' +
        id +
        '/">Desenvolvedor Júnior</a><span class="jobLocation">Barueri, BR</span></td></tr></table>',
    );
  };
  await consultar();
  assert.deepEqual(chamadas, ['pt_BR-0', 'pt_BR-1', 'en_US-0', 'en_GB-0']);
  const listar = () =>
    banco.prepare('SELECT * FROM vagas WHERE fonte_id=? ORDER BY id_externo').all(fonte);
  const vagas = listar();
  assert.deepEqual(
    vagas.map((v) => v.id_externo),
    ['api-1', 'api-2', 'portal:3', 'portal:4'],
  );
  assert.equal(vagas[0].acompanhamento, 'interesse');
  assert.equal(vagas[1].ausencias, 0);
  assert.equal(vagas[2].modalidade, 'remoto');
  globalThis.fetch = async () =>
    Response.json({ count: 3, data: [anuncio(1), anuncio(3), anuncio(4)] });
  await consultar();
  assert.deepEqual(
    listar().map((v) => v.id_externo),
    ['api-1', 'api-2', 'portal:3', 'portal:4'],
  );
  assert.equal(listar()[1].ausencias, 1);
});

test('Capgemini mantém erros diferentes de 403 e rejeita páginas incompletas ou de outro país', async (t) => {
  simular(t);
  const origem = identificarOrigem('https://www.capgemini.com/br-pt/carreira/busca-de-vagas/');
  const consultar = () => coletarVagas(origem, 'CAP');
  globalThis.fetch = async () => new Response(null, { status: 500 });
  await assert.rejects(consultar(), /HTTP 500/);
  for (const pagina of [
    '<html></html>',
    '<table id="searchresults" aria-label="resultados 1 a 1 de 1"><tr class="data-row"><a href="/job/Cargo/1/">Cargo</a><span class="jobLocation">Lisboa, PT</span></tr></table>',
  ]) {
    globalThis.fetch = async (entrada) =>
      String(entrada).includes('azurewebsites.net')
        ? new Response(null, { status: 403 })
        : new Response(pagina);
    await assert.rejects(consultar(), /Paginação incompleta|localização inválida/);
  }
});
