import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, readdirSync } from 'node:fs';
import { identificarOrigem } from '../coleta/origem.ts';
import { coletarVagas } from '../coleta/fontes.ts';
import { classificar } from '../classificacao/classificador.ts';

test('as migrações acrescentam dez fontes a um cadastro com iFood, Wellhub e Nubank, mantendo o perfil e o histórico', (t) => {
  const banco = new DatabaseSync(':memory:');
  t.after(() => banco.close());
  for (const nome of readdirSync('migracoes')
    .filter((n) => n.endsWith('.sql') && n < '0014')
    .sort())
    banco.exec(readFileSync('migracoes/' + nome, 'utf8'));
  banco.exec(`INSERT INTO fontes(nome,url,plataforma,identificador,ativa,estado)
 VALUES('iFood','https://job-boards.greenhouse.io/ifoodcarreiras?utm_source=site','greenhouse','ifoodcarreiras',0,'pausada');
 INSERT INTO vagas(fonte_id,id_externo,titulo,empresa,url,classificacao,motivo,acompanhamento)
 SELECT id,'91','Desenvolvedor','iFood','https://job-boards.greenhouse.io/ifoodcarreiras/jobs/91','pendente','Teste','interesse' FROM fontes WHERE nome='iFood';`);
  const perfil = banco.prepare('SELECT * FROM configuracao').get();
  const antes = banco.prepare('SELECT COUNT(*) AS n FROM fontes').get().n;
  const incluir = readFileSync('migracoes/0015_portais_tecnologia.sql', 'utf8');
  banco.exec(readFileSync('migracoes/0014_detalhes_vagas.sql', 'utf8'));
  banco.exec(incluir);
  banco.exec(incluir);
  const depois = banco.prepare('SELECT * FROM fontes').all();
  assert.equal(depois.length, antes + 10);
  assert.equal(depois.find((f) => f.nome === 'iFood').ativa, 0);
  assert.equal(banco.prepare('SELECT acompanhamento FROM vagas').get().acompanhamento, 'interesse');
  assert.deepEqual(banco.prepare('SELECT * FROM configuracao').get(), perfil);
  assert.equal(banco.prepare('PRAGMA foreign_key_check').all().length, 0);
  const portais = [
    'https://asaas.gupy.io/',
    'https://carreirasomie.gupy.io/',
    'https://carreira.inhire.com.br/carreiras-olist/',
    'https://www.nuvemshop.com.br/trabalhe-na-nuvemshop',
    'https://carreira.inhire.com.br/carreiras/contabilizei/',
    'https://carreiras.quintoandar.com.br/vagas-abertas/',
    'https://job-boards.greenhouse.io/ifoodcarreiras',
    'https://nu.com/pt/carreiras/departamentos/engineering',
    'https://job-boards.greenhouse.io/gympass?departments%5B%5D=4007021002',
    'https://lp.cloudwalk.io/jobs',
    'https://jobs.ashbyhq.com/docplanner',
    'https://jobs.ashbyhq.com/doctoralia-brasil',
    'https://gaudium.gupy.io/',
    'https://www.rdstation.com/trabalhe-conosco/',
  ];
  for (const url of portais) {
    const alvo = identificarOrigem(url);
    assert.notEqual(alvo.plataforma, 'pendente', url);
    const cadastradas = depois.filter(
      (f) => f.identificador === alvo.identificador && f.plataforma === alvo.plataforma,
    );
    assert.equal(cadastradas.length, 1, url);
    assert.deepEqual(identificarOrigem(cadastradas[0].url), alvo);
  }
});

test('CloudWalk valida a quantidade e usa a modalidade e o código da vaga compartilhada', async (t) => {
  const origem = identificarOrigem('https://lp.cloudwalk.io/jobs');
  const id = '12345678901234567890-a';
  const titulo = 'Junior Software Developer';
  const caminho = '/jobs/oportunidade-' + id;
  const url = 'https://lp.cloudwalk.io' + caminho;
  let total = 1;
  t.mock.method(
    globalThis,
    'fetch',
    async (u: URL) =>
      new Response(
        u.href === origem.url
          ? `Showing ${total} position<ul class="jobs-webflow_cards__abc"><li><a href="${caminho}"><p class="cardTitle">${titulo}</p><p class="cardMeta">Brasil · Full time</p></a></li></ul>
  <script>{"id":"${id}","title":"${titulo}","location_type":"remote"}</script>`
          : `<script type="application/ld+json">{"@graph":[{"@type":"JobPosting","identifier":{"value":"${id}"},"title":"${titulo}","url":"${url}","description":"Desenvolvimento TypeScript","datePosted":"2026-12-28"}]}</script>`,
      ),
  );
  const [vaga] = await coletarVagas(origem, 'CloudWalk / InfinitePay');
  assert.equal(vaga.idExterno, id);
  assert.equal(vaga.detalhes?.tecnologias, 'TypeScript');
  assert.equal(vaga.detalhes?.contratacao, 'Full time');
  assert.equal(classificar(vaga, ['junior']).classificacao, 'elegivel');
  total = 2;
  await assert.rejects(coletarVagas(origem, 'CloudWalk'), /incompleta/);
});

test('RD Station extrai JSON-LD da TOTVS e rejeita endereço ou anúncio incompatível', async (t) => {
  const origem = identificarOrigem('https://www.rdstation.com/trabalhe-conosco/');
  const titulo = 'Trainee de QA';
  let url = 'https://atracaodetalentos.totvs.app/vempratotvs/101/trainee';
  let destino = url;
  t.mock.method(
    globalThis,
    'fetch',
    async (u: URL) =>
      new Response(
        u.href === origem.url
          ? `<ul class="jobs"><li><a href="${url}">${titulo}</a><span class="texto location">Remoto</span></li></ul>`
          : `<link rel="canonical" href="${destino}"><script type="application/ld+json">{"@type":"JobPosting","title":"${titulo}","applicantLocationRequirements":{"name":"Brazil"},"description":"Testes em Java","validThrough":"2027-01-05","baseSalary":{"currency":"BRL","value":{"value":3500,"unitText":"MONTH"}}};</script>`,
      ),
  );
  const [vaga] = await coletarVagas(origem, 'RD Station');
  assert.equal(vaga.detalhes?.inscricoesAte, '2027-01-06T02:59:59.000Z');
  assert.equal(vaga.detalhes?.remuneracao, 'BRL 3500 MONTH');
  assert.equal(classificar(vaga, ['trainee']).classificacao, 'elegivel');
  destino = url + '-outra';
  await assert.rejects(coletarVagas(origem, 'RD Station'), /não corresponde/);
  url = 'https://externo.test/vempratotvs/101/trainee';
  await assert.rejects(coletarVagas(origem, 'RD Station'), /inesperado/);
});

test('Docplanner e Doctoralia compartilham cadastro e códigos, com preferência pelo anúncio brasileiro', async (t) => {
  const origem = identificarOrigem('https://jobs.ashbyhq.com/docplanner');
  assert.deepEqual(identificarOrigem('https://jobs.ashbyhq.com/doctoralia-brasil/'), origem);
  let erro = false;
  t.mock.method(globalThis, 'fetch', async (url: URL) => {
    const quadro = url.pathname.split('/').pop();
    if (erro && quadro === 'docplanner') return new Response('', { status: 429 });
    const ids = quadro === 'docplanner' ? ['a', 'b'] : ['a'];
    return Response.json({
      jobs: ids.map((id) => ({
        id,
        title: 'Software Developer',
        employmentType: 'Intern',
        jobUrl: 'https://jobs.ashbyhq.com/' + quadro + '/' + id + '?utm_source=exemplo',
        workplaceType: 'Remote',
        location: 'Brasil',
        descriptionPlain: 'Python, SQL',
        isListed: true,
      })),
    });
  });
  const vagas = await coletarVagas(origem, 'Grupo');
  assert.equal(vagas.length, 2);
  assert.equal(vagas[0].empresa, 'Doctoralia Brasil');
  assert.equal(vagas[0].url, 'https://jobs.ashbyhq.com/doctoralia-brasil/a');
  assert.equal(classificar(vagas[0], ['estagio']).classificacao, 'elegivel');
  assert.equal(vagas[0].detalhes?.tecnologias, 'Python, SQL');
  erro = true;
  await assert.rejects(coletarVagas(origem, 'Grupo'), /Docplanner.*429/);
});

test('Gupy, InHire e Greenhouse rejeitam quadro incorreto ou incompleto', async (t) => {
  let corpo = '';
  t.mock.method(globalThis, 'fetch', async () => new Response(corpo));
  corpo = JSON.stringify({ tenantName: 'Empresa errada', jobsPage: [] });
  await assert.rejects(
    coletarVagas(identificarOrigem('https://carreira.inhire.com.br/carreiras-olist/'), 'Olist'),
    /outro quadro/,
  );
  corpo = JSON.stringify({ jobs: [], meta: { total: 2 } });
  await assert.rejects(
    coletarVagas(
      identificarOrigem('https://carreiras.quintoandar.com.br/vagas-abertas/'),
      'QuintoAndar',
    ),
    /total/,
  );
  corpo =
    '<script id="__NEXT_DATA__">' +
    JSON.stringify({ props: { pageProps: { subdomain: 'outra', jobs: [] } } }) +
    '</script>';
  await assert.rejects(
    coletarVagas(identificarOrigem('https://gaudium.gupy.io/'), 'Gaudium'),
    /empresa esperada/,
  );
});

test('Wellhub, iFood e Nubank reaproveitam seus quadros, sem perder outras áreas de TI', () => {
  for (const [entrada, oficial] of [
    [
      'https://job-boards.greenhouse.io/gympass?departments%5B%5D=4007021002',
      'https://job-boards.greenhouse.io/gympass',
    ],
    [
      'https://boards.greenhouse.io/ifoodcarreiras/',
      'https://job-boards.greenhouse.io/ifoodcarreiras',
    ],
    ['https://nu.com/pt/carreiras/departamentos/engineering', 'https://jobs.ashbyhq.com/nubank'],
  ])
    assert.deepEqual(identificarOrigem(entrada), identificarOrigem(oficial));
});
