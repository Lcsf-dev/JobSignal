import assert from 'node:assert/strict';
import { test } from 'node:test';
import { identificarOrigem } from '../coleta/origem.ts';
import { coletarVagas } from '../coleta/fontes.ts';
import { classificar } from '../classificacao/classificador.ts';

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
