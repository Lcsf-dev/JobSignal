import assert from 'node:assert/strict';
import { test } from 'node:test';
import { classificar } from '../classificacao/classificador.ts';
import { identificarOrigem } from '../coleta/origem.ts';
import { coletarNerdin, extrairVagasNerdin } from '../integracoes/nerdin.ts';

const base = 'https://www.nerdin.com.br/vagas.php';
const inicio = 'https://www.nerdin.com.br/vagas-estagio-junior.php';
const tipos = ['estagio', 'trainee', 'junior', 'analista_junior'];
const perfil = { modalidades: ['remoto'], estados: [], noturnas: false };

function cartao(id: number, titulo: string, resumo: string, local = '') {
  return `<div class="vaga-card" data-href="vaga_emprego/vaga-exemplo-${id}.php">
    <h3 class="vaga-titulo"><i class="fa-fire"></i>${titulo}<span class="vaga-nova-badge">Nova</span></h3>
    <p class="vaga-resumo-linha">${resumo}</p>
    <span class="vaga-empresa-nome">Empresa</span>
    <div class="vaga-local-linha"><i></i><span>${local}</span></div>
    <p class="vaga-meta-extra">Sistemas • Hoje</p>
    <div class="vaga-card-actions">Candidatar</div></div>`;
}

function detalhe(id: number, dados = {}) {
  return `<script type="application/ld+json">${JSON.stringify({
    '@type': 'JobPosting',
    identifier: { value: String(id) },
    datePosted: '2026-12-28T00:00:00',
    jobLocationType: 'TELECOMMUTE',
    applicantLocationRequirements: { name: 'BR' },
    ...dados,
  })}</script>`;
}

test('Nerdin limpa os ícones, respeita o nível do título e isola o último cartão', () => {
  const vagas = extrairVagasNerdin(
    cartao(1, 'Analista de Suporte', 'CLT • Junior • Home Office') +
      cartao(2, 'Desenvolvedor Sênior', 'Junior') +
      cartao(3, 'Programador', 'Estagio') +
      cartao(4, 'Assistente', 'Trainee') +
      '<footer>Remoto Brasil</footer>',
    'Nerdin',
    base,
  );
  assert.deepEqual(
    vagas.map((v) => v.titulo),
    [
      'Analista de Suporte - Júnior',
      'Desenvolvedor Sênior',
      'Programador - Estágio',
      'Assistente - Trainee',
    ],
  );
  assert.equal(classificar(vagas[0], tipos).tipo, 'analista_junior');
  assert.equal(classificar(vagas[0], tipos).classificacao, 'pendente');
  assert.doesNotMatch(vagas[3].descricao, /Remoto Brasil/);
  assert.equal(identificarOrigem(inicio).plataforma, 'nerdin');
  assert.equal(
    identificarOrigem('https://www.nerdin.com.br/vagas-outras.php').plataforma,
    'pendente',
  );
});

test('Nerdin pagina, une listagens, consulta trainee e confirma o país pelo anúncio correto', async (t) => {
  const chamadas: string[] = [];
  t.mock.method(globalThis, 'fetch', async (endereco: URL) => {
    chamadas.push(endereco.href);
    if (endereco.href === base)
      return new Response(
        cartao(1, 'Analista de Suporte', 'Junior • Home Office') + 'Mostrando vagas 1–1 de 2',
      );
    if (endereco.searchParams.has('pagina'))
      return new Response(
        cartao(2, 'Estágio em Dados', 'Home Office') + 'Mostrando vagas 2–2 de 2',
      );
    if (endereco.href === inicio)
      return new Response(
        cartao(1, 'Analista de Suporte', 'Junior') + cartao(3, 'Desenvolvedor', 'Junior'),
      );
    if (endereco.searchParams.get('filtro_nivel[]') === '6')
      return new Response(cartao(4, 'Suporte Técnico', 'Trainee'));
    const id = Number(endereco.pathname.match(/-(\d+)\.php/)?.[1]);
    if (id === 3) return new Response(detalhe(999));
    return new Response(detalhe(id));
  });
  const vagas = await coletarNerdin('Nerdin', base, tipos);
  assert.equal(chamadas.length, 8);
  assert.deepEqual(
    vagas.map((v) => classificar(v, tipos).classificacao),
    ['elegivel', 'elegivel', 'pendente', 'elegivel'],
  );
  assert.equal(vagas[0].publicadaEm, '2026-12-28T03:00:00.000Z');
  assert.equal(vagas[2].publicadaEm, undefined);
  assert.equal(vagas.parcial, true);
});

test('Nerdin mantém termos da busca, recusa links externos e tolera detalhe indisponível', async (t) => {
  const acessos: string[] = [];
  t.mock.method(globalThis, 'fetch', async (u: URL) => {
    acessos.push(u.href);
    if (u.pathname === '/vagas.php')
      return new Response(
        cartao(1, 'Desenvolvedor Jr', 'Home Office').replace(
          'vaga_emprego/',
          'https://externo.test/vaga_emprego/',
        ) +
          cartao(2, 'Desenvolvedor Jr', 'Home Office') +
          cartao(3, 'Analista Jr', 'Home Office'),
      );
    return new Response('', { status: 404 });
  });
  const vagas = await coletarNerdin('Nerdin', base + '?Cargo=desenvolvedor', ['junior']);
  assert.deepEqual(acessos, [
    base + '?Cargo=desenvolvedor',
    'https://www.nerdin.com.br/vaga_emprego/vaga-exemplo-2.php',
  ]);
  assert.equal(vagas.length, 2);
  assert.equal(vagas.parcial, true);
  assert.equal(classificar(vagas[0], tipos).classificacao, 'pendente');
  assert.throws(() => extrairVagasNerdin('<html>Erro</html>', 'Nerdin', base));
  assert.deepEqual(extrairVagasNerdin('Nenhuma vaga encontrada', 'Nerdin', base), []);
});

test('Nerdin confirma nível na categoria individual e respeita vagas afirmativas e país', async (t) => {
  t.mock.method(globalThis, 'fetch', async (u: URL) => {
    if (u.href === inicio)
      return new Response(
        [1, 2, 3, 4]
          .map((id) => cartao(id, 'Desenvolvimento de Software', 'CLT • Home Office'))
          .join(''),
      );
    const id = Number(u.pathname.match(/-(\d+)\.php/)?.[1]);
    return new Response(
      detalhe(id, {
        occupationalCategory: id === 1 ? 'Sistemas' : 'Sistemas / Junior',
        description:
          id === 2 ? 'Vaga exclusiva para mulheres' : id === 3 ? 'Vaga exclusiva para PcD' : '',
        applicantLocationRequirements: { name: id === 4 ? 'Portugal' : 'BR' },
      }),
    );
  });
  const vagas = await coletarNerdin('Nerdin', inicio, ['junior']);
  const resultado = vagas.map((v) =>
    classificar(v, ['junior'], { incluirPcd: false, incluirMulheres: false }, perfil),
  );
  assert.deepEqual(
    resultado.map((v) => v.classificacao),
    ['pendente', 'descartada', 'descartada', 'pendente'],
  );
  assert.equal(resultado[0].tipo, null);
  assert.equal(
    classificar(vagas[1], ['junior'], { incluirPcd: true, incluirMulheres: true }, perfil)
      .classificacao,
    'elegivel',
  );
  assert.equal(
    classificar(vagas[2], ['junior'], { incluirPcd: true, incluirMulheres: true }, perfil)
      .classificacao,
    'elegivel',
  );
});

test('Nerdin distribui os detalhes e preserva os já lidos ao atingir o limite', async (t) => {
  const pagina = Array.from({ length: 35 }, (_, i) =>
    cartao(i + 1, 'Desenvolvedor Jr', 'Home Office'),
  ).join('');
  const acessos: number[] = [];
  t.mock.method(globalThis, 'fetch', async (u: URL) => {
    if (u.href === inicio) return new Response(pagina);
    const id = Number(u.pathname.match(/-(\d+)\.php/)?.[1]);
    acessos.push(id);
    return new Response(detalhe(id));
  });
  const primeira = await coletarNerdin('Nerdin', inicio, tipos);
  assert.equal(acessos.length, 30);
  const anteriores = new Map(primeira.filter((v) => v.publicadaEm).map((v, i) => [v.idExterno, i]));
  const segunda = await coletarNerdin('Nerdin', inicio, tipos, { perfil, anteriores });
  assert.deepEqual(acessos.slice(30, 35), [31, 32, 33, 34, 35]);
  assert.equal(segunda.preservadas, 5);
  assert.equal(segunda.length, 30);
  assert.ok(segunda.every((v) => classificar(v, tipos).classificacao === 'elegivel'));
});
