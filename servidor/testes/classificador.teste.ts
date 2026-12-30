// Estes testes usam anúncios fictícios para avaliar as regras sem acessar sites ou o banco.
import assert from 'node:assert/strict';
import test from 'node:test';
import { classificar, type TipoVaga, type VagaColetada } from '../classificacao/classificador.ts';

// O conjunto de níveis ativos representa as escolhas da pessoa no painel.
const tipos: TipoVaga[] = ['estagio', 'trainee', 'junior', 'analista_junior'];
// O auxiliar preenche os dados comuns para que cada teste altere só a característica de interesse.
function vaga(
  titulo: string,
  localidade = 'Remoto - Brasil',
  descricao = 'Desenvolvimento de software remoto para pessoas residentes no Brasil',
): VagaColetada {
  return {
    idExterno: '1',
    titulo,
    empresa: 'Empresa Exemplo',
    url: 'https://example.com/vaga',
    localidade,
    descricao,
  };
}

// Variamos a escrita do nível para verificar se abreviações produzem o mesmo resultado.
test('quadros corporativos aceitam TI por atribuição, sem exigir uma linguagem específica', () => {
  const perfil = {
    modalidades: ['remoto', 'hibrido', 'presencial'],
    estados: ['RJ'],
    noturnas: false,
  };
  const analisar = (titulo: string, localidade = 'Remoto · Brasil', descricao = '') =>
    classificar({ ...vaga(titulo, localidade, descricao), detalhes: {} }, tipos, undefined, perfil)
      .classificacao;
  for (const titulo of [
    'Trainee de Implantação',
    'IT Trainee',
    'Junior Systems Analyst',
    'Junior Test Engineer',
    'Estágio em Desenvolvimento',
    'Junior Application Support',
    'Estágio em Automação',
    'Analista de Sustentação Jr',
    'Estágio em QA',
    'Junior Mobile Developer',
    'Estágio em Redes',
    'Analista de Dados Jr',
  ])
    assert.equal(analisar(titulo), 'elegivel', titulo);
  assert.equal(analisar('Estágio em Suporte de Hardware'), 'descartada');
  assert.equal(
    analisar('Junior Technical Support', 'Remote Brazil', 'Hardware support'),
    'descartada',
  );
  assert.equal(
    analisar('Analista de Suporte Jr', 'Remoto Brasil', 'Manutenção de notebooks e computadores'),
    'descartada',
  );
  assert.equal(analisar('Trainee de Redes', 'Híbrido · RJ'), 'descartada');
  assert.equal(analisar('Analista de Sistemas Jr', 'Híbrido · RJ'), 'elegivel');
  assert.equal(analisar('Analista de Sistemas Jr', 'Presencial · SP'), 'descartada');
  assert.equal(
    analisar('Analista de Pré-Vendas Júnior', 'Remoto Brasil', 'Vendemos tecnologia e software'),
    'descartada',
  );
  assert.equal(analisar('Junior Developer', 'Remoto - Espanha', 'Filiais no Brasil'), 'pendente');
});

test('reconhece variações de júnior e analista júnior', () => {
  assert.equal(classificar(vaga('Desenvolvedor Jr.'), tipos).tipo, 'junior');
  assert.equal(classificar(vaga('Analista de Dados Júnior'), tipos).tipo, 'analista_junior');
  assert.equal(classificar(vaga('Analista Junior de Sistemas'), tipos).tipo, 'analista_junior');
});

// Habilitar um dos dois níveis não deve incluir automaticamente o outro.
test('estágio e trainee são opções independentes', () => {
  assert.equal(classificar(vaga('Estágio em QA'), tipos).tipo, 'estagio');
  assert.equal(classificar(vaga('Trainee de Infraestrutura'), tipos).tipo, 'trainee');
  assert.equal(classificar(vaga('Estágio em QA'), ['junior']).classificacao, 'descartada');
});

// Remoto e Brasil são critérios independentes. Retiramos uma evidência de cada vez.
test('não aprova vaga sem confirmação de remoto e Brasil', () => {
  assert.equal(
    classificar(vaga('Desenvolvedor Júnior', 'São Paulo', 'Desenvolvimento de software'), tipos)
      .classificacao,
    'pendente',
  );
  assert.equal(
    classificar(
      vaga('Desenvolvedor Júnior', 'Remoto - Portugal', 'Desenvolvimento de software'),
      tipos,
    ).classificacao,
    'pendente',
  );
  assert.equal(
    classificar(vaga('Desenvolvedor Júnior', 'Híbrido - Brasil'), tipos).classificacao,
    'descartada',
  );
});

// A justificativa precisa identificar a condição que impediu a aprovação.
test('explica a modalidade presencial ou híbrida identificada', () => {
  const resultado = classificar(
    vaga('Analista de Testes Júnior (Híbrido)', 'São Bernardo do Campo - SP'),
    tipos,
  );
  assert.equal(resultado.classificacao, 'descartada');
  assert.match(resultado.motivo, /Híbrido/);
  assert.match(resultado.motivo, /São Bernardo do Campo/);
  assert.match(resultado.motivo, /100% remotas no Brasil/);
  assert.equal(
    classificar(vaga('Desenvolvedor Júnior', 'Remoto · híbrido dois dias por semana'), tipos)
      .classificacao,
    'descartada',
  );
});

// Uma mensagem genérica de inclusão pode aparecer em uma vaga aberta a todos.
test('não confunde menção inclusiva com vaga exclusiva para PCD', () => {
  assert.equal(
    classificar(
      vaga(
        'Desenvolvedor Júnior',
        'Remoto - Brasil',
        'Desenvolvimento de software. Pessoas PCD também são bem-vindas.',
      ),
      tipos,
    ).classificacao,
    'elegivel',
  );
  assert.equal(
    classificar(
      vaga(
        'Desenvolvedor Júnior',
        'Remoto - Brasil',
        'Desenvolvimento de software. Vaga exclusiva para PCD.',
      ),
      tipos,
    ).classificacao,
    'descartada',
  );
});

// Ao incluir uma vaga afirmativa, o cartão ainda precisa do marcador correspondente.
test('permite incluir vaga afirmativa para PcD e exibe o marcador', () => {
  const resultado = classificar(
    vaga(
      'Desenvolvedor Júnior',
      'Remoto - Brasil',
      'Vaga exclusiva para Pessoas com Deficiência. Desenvolvimento de software.',
    ),
    tipos,
    { incluirPcd: true, incluirMulheres: true },
  );
  assert.equal(resultado.classificacao, 'elegivel');
  assert.deepEqual(resultado.marcadores, ['pcd']);
});

// Comparamos o efeito de mudar a preferência mantendo o anúncio.
test('filtra vagas afirmativas para mulheres conforme a preferência', () => {
  const oportunidade = vaga('Analista de Dados Júnior - Vaga afirmativa para mulheres');
  const incluída = classificar(oportunidade, tipos, { incluirPcd: false, incluirMulheres: true });
  const excluída = classificar(oportunidade, tipos, { incluirPcd: false, incluirMulheres: false });
  assert.equal(incluída.classificacao, 'elegivel');
  assert.deepEqual(incluída.marcadores, ['mulheres']);
  assert.equal(excluída.classificacao, 'descartada');
  assert.match(excluída.motivo, /desativada nos filtros/);
});

// A área da empresa por si só não comprova que as tarefas do cargo sejam de tecnologia.
test('não aceita estágio de RH de uma empresa de software', () => {
  assert.equal(classificar(vaga('Estágio em RH'), tipos).classificacao, 'descartada');
});
