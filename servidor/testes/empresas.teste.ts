// Os cenários são locais. Nenhum teste faz inscrição, grava no D1 de produção ou envia e-mail.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { coletarVagas } from '../coleta/fontes.ts';
import { identificarOrigem } from '../coleta/origem.ts';
import { classificar, consultarDetalhes } from '../classificacao/classificador.ts';

const migracao = readFileSync('migracoes/0013_empresas.sql', 'utf8');

test('a migração inclui 22 empresas, reaproveita cadastros e preserva preferências, pausas e candidaturas', (t) => {
  const banco = new DatabaseSync(':memory:');
  t.after(() => banco.close());
  for (const arquivo of readdirSync('migracoes')
    .filter((a) => a.endsWith('.sql') && a < '0013')
    .sort())
    banco.exec(readFileSync('migracoes/' + arquivo, 'utf8'));
  banco.exec(`
    INSERT INTO fontes(nome,url,plataforma,ativa,estado) VALUES
      ('EBIX','https://ebix.compleo.com.br/','compleo',0,'excluida'),
      ('Nubank','https://job-boards.greenhouse.io/nubank/','greenhouse',1,'ativa'),
      ('Radix','https://radixeng.com.br/pessoas-e-carreiras','pendente',0,'integracao_pendente'),
      ('Stone','https://job-boards.greenhouse.io/stone#vagas','greenhouse',0,'pausada'),
      ('Outra','https://example.org/','pendente',0,'integracao_pendente');
    INSERT INTO vagas(fonte_id,id_externo,titulo,empresa,url,classificacao,motivo,acompanhamento,arquivada_em)
      SELECT id,'1','Estágio em TI',nome,url,'elegivel','Teste','candidatura',CURRENT_TIMESTAMP FROM fontes WHERE nome='EBIX';
  `);
  const antigos = banco.prepare('SELECT id,nome,url FROM fontes ORDER BY id').all();
  const perfil = banco.prepare('SELECT * FROM configuracao').get();
  const vaga = banco.prepare('SELECT * FROM vagas').get();
  banco.exec(migracao);
  const fontes = banco.prepare('SELECT * FROM fontes ORDER BY id').all();
  assert.equal(fontes.length, 24);
  assert.deepEqual(
    banco.prepare('SELECT id,nome,url FROM fontes ORDER BY id LIMIT 6').all(),
    antigos,
  );
  assert.equal(fontes.find((f) => f.nome === 'Stone')?.ativa, 0);
  assert.equal(fontes.find((f) => f.nome === 'EBIX')?.ativa, 1);
  assert.equal(fontes.find((f) => f.nome === 'Radix')?.ativa, 1);
  assert.equal(fontes.find((f) => f.nome === 'Outra')?.plataforma, 'pendente');
  for (const fonte of fontes) {
    const origem = identificarOrigem(String(fonte.url));
    assert.equal(origem.plataforma, fonte.plataforma, String(fonte.nome));
    assert.equal(origem.identificador, fonte.identificador, String(fonte.nome));
  }
  banco.exec(migracao);
  assert.deepEqual(banco.prepare('SELECT * FROM fontes ORDER BY id').all(), fontes);
  assert.deepEqual(banco.prepare('SELECT * FROM configuracao').get(), perfil);
  assert.deepEqual(banco.prepare('SELECT * FROM vagas').get(), vaga);
});

test('a seleção de cargos usa os níveis, as modalidades, o turno e os estados do perfil', () => {
  const perfil = { modalidades: ['hibrido'], estados: ['RJ'], noturnas: true };
  const analisar = (titulo: string, tipos: string[], localidade = 'Híbrido · RJ · Noturno') =>
    classificar({ titulo, localidade, descricao: '' }, tipos, undefined, perfil);
  for (const [titulo, tipo] of [
    ['IT Internship', 'estagio'],
    ['Software Engineering Intern', 'estagio'],
    ['Technology Trainee', 'trainee'],
    ['Junior Developer', 'junior'],
    ['Programador Jr.', 'junior'],
    ['Junior Programmer', 'junior'],
    ['Junior Data Analyst', 'analista_junior'],
    ['Junior Systems Analyst', 'analista_junior'],
    ['Junior Software Engineer', 'junior'],
    ['Analista de Dados Júnior', 'analista_junior'],
    ['Back-end Pleno', 'pleno'],
    ['Front-end Senior', 'senior'],
    ['Full Stack Tech Lead', 'lider_tecnico'],
    ['Cientista de Dados Júnior, Pleno e Sênior', 'senior'],
  ]) {
    assert.equal(consultarDetalhes(titulo, [tipo]), true, titulo);
    assert.equal(analisar(titulo, [tipo]).classificacao, 'elegivel', titulo);
  }
  assert.equal(analisar('Junior Developer', ['senior']).classificacao, 'descartada');
  assert.equal(
    analisar('Junior Developer', ['junior'], 'Híbrido · SP · Noturno').classificacao,
    'descartada',
  );
  assert.equal(
    analisar('Junior Developer', ['junior'], 'Remoto · Brasil · Noturno').classificacao,
    'descartada',
  );
  assert.equal(analisar('Junior Developer', ['junior'], 'Híbrido · RJ').classificacao, 'pendente');
  assert.equal(analisar('Full Stack Developer', ['junior']).classificacao, 'pendente');
});

// As respostas simulam somente os campos públicos que o coletor precisa interpretar.
test('Greenhouse aceita mais de cem anúncios e rejeita totais divergentes e páginas repetidas', async (t) => {
  const origem = identificarOrigem('https://job-boards.greenhouse.io/stone');
  const jobs = Array.from({ length: 101 }, (_, id) => ({
    id: id + 1,
    title: 'Estágio',
    absolute_url: 'https://example.org/' + id,
    content: '&lt;p&gt;Tecnologia&lt;/p&gt;',
    first_published: '2026-01-01T12:00:00Z',
  }));
  let total = 101;
  t.mock.method(globalThis, 'fetch', async () => Response.json({ jobs, meta: { total } }));
  const vagas = await coletarVagas(origem, 'Empresa');
  assert.equal(vagas.length, 101);
  assert.equal(vagas[0].descricao, 'Tecnologia');
  assert.equal(vagas[0].publicadaEm, '2026-01-01T12:00:00.000Z');
  total = 102;
  await assert.rejects(coletarVagas(origem, 'Empresa'), /total/);
  jobs.push(jobs[0]);
  await assert.rejects(coletarVagas(origem, 'Empresa'), /repetiu/);
});

test('a Gupy compara o ID da empresa mesmo quando o subdomínio interno tem outro nome', async (t) => {
  const origem = identificarOrigem('https://stefanini.gupy.io/');
  let id = 12;
  const pagina = (dados: object) =>
    new Response(
      '<p>1 vaga encontrada</p><script id="__NEXT_DATA__">' +
        JSON.stringify({ props: { pageProps: { subdomain: 'stefanini', ...dados } } }) +
        '</script>',
    );
  t.mock.method(globalThis, 'fetch', async (url) =>
    String(url) === origem.url
      ? pagina({
          careerPage: { companyId: 12 },
          jobs: [{ id: 42, title: 'IT Intern', workplace: { address: {} } }],
        })
      : pagina({
          job: {
            company: { id, subdomain: 'outro' },
            id: 42,
            status: 'published',
            name: 'IT Intern',
            workplaceType: 'remote',
            addressCountry: 'Brasil',
          },
        }),
  );
  assert.equal((await coletarVagas(origem, 'Empresa'))[0].localidade, 'Remoto · Brasil');
  id = 13;
  await assert.rejects(coletarVagas(origem, 'Empresa'), /mudou/);
});

test('Accenture avança pelo total informado e recusa uma página ausente', async (t) => {
  const origem = identificarOrigem('https://www.accenture.com/br-pt/careers/jobsearch');
  let incompleta = false;
  const inicios: number[] = [];
  t.mock.method(globalThis, 'fetch', async (_url, opcoes) => {
    const inicio = Number(opcoes.body.get('startIndex'));
    inicios.push(inicio);
    const data = Array.from({ length: inicio === 0 ? 12 : incompleta ? 0 : 1 }, (_, i) => ({
      requisitionId: String(inicio + i),
      title: 'Software Engineer',
      jobDetailUrl: 'https://www.accenture.com/{0}/careers/jobdetails?id=' + (inicio + i),
    }));
    return Response.json({ totalHits: { total: 13 }, data });
  });
  assert.equal((await coletarVagas(origem, 'Empresa')).length, 13);
  assert.deepEqual(inicios, [0, 12]);
  incompleta = true;
  await assert.rejects(coletarVagas(origem, 'Empresa'), /incompleta/);
});

test('GFT aceita os dois caminhos de candidatura e preserva os códigos e o filtro de nível', async (t) => {
  const origem = identificarOrigem('https://jobs.gft.com/go/brazil/4412501/');
  const consultas: string[] = [];
  let caminho = '/Peru/job/Dados-&amp;-Sistemas/202/';
  t.mock.method(globalThis, 'fetch', async (url: URL) => {
    consultas.push(url.href);
    if (url.href !== origem.url) return new Response('<span itemprop="description">Remoto</span>');
    return new Response(`<span class="paginationLabel">Resultados 1 – 2 de 2</span>
      <tr class="data-row"><td><a href="/job/Desenvolvimento/101/">Desenvolvedor Pleno</a></td></tr>
      <tr class="data-row"><td><a href="${caminho}">Analista de Dados Júnior</a></td></tr>`);
  });
  const vagas = await coletarVagas(origem, 'GFT Technologies', undefined, undefined, [
    'analista_junior',
  ]);
  assert.deepEqual(
    vagas.map((vaga) => vaga.idExterno),
    ['101', '202'],
  );
  assert.equal(vagas[0].url, 'https://jobs.gft.com/job/Desenvolvimento/101/');
  assert.equal(vagas[1].url, 'https://jobs.gft.com/Peru/job/Dados-&-Sistemas/202/');
  assert.deepEqual(consultas, [origem.url, vagas[1].url]);
  assert.equal(vagas[1].descricao, 'Remoto');
  caminho = 'https://externo.test/Peru/job/Dados/202/';
  await assert.rejects(coletarVagas(origem, 'GFT Technologies'), /sem link de candidatura/);
});

test('um quadro vazio confirmado difere de bloqueio, totais ausentes e HTML desconhecido', async (t) => {
  const respostas = [
    ['https://jobs.ashbyhq.com/nubank', { jobs: [] }],
    ['https://www.serasaexperian.com.br/carreiras', { content: [], totalFound: 0 }],
    ['https://jobs.gft.com/go/brazil/4412501/', 'Nenhum resultado encontrado'],
    ['https://job-boards.greenhouse.io/zupinnovation', { jobs: [], meta: { total: 0 } }],
    ['https://www.accenture.com/br-pt/careers/jobsearch', { totalHits: { total: 0 }, data: [] }],
  ] as const;
  let resposta: Response;
  t.mock.method(globalThis, 'fetch', async () => resposta);
  for (const [url, conteudo] of respostas) {
    const origem = identificarOrigem(url);
    resposta = typeof conteudo === 'string' ? new Response(conteudo) : Response.json(conteudo);
    assert.deepEqual(await coletarVagas(origem, 'Empresa'), []);
    resposta = Response.json({});
    await assert.rejects(coletarVagas(origem, 'Empresa'));
    resposta = new Response('Bloqueio', { status: 403 });
    await assert.rejects(coletarVagas(origem, 'Empresa'), /HTTP 403/);
  }
});
