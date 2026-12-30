import { resposta } from './respostas.ts';

// A linha extra indica se há outra página, sem fazer uma contagem a cada filtro.
export async function listar(banco: D1Database, caminho: string, filtros: URLSearchParams) {
  // A primeira página tem índice zero. O tamanho define quantos itens a interface quer exibir.
  const pagina = Number(filtros.get('pagina') ?? 0);
  const tamanho = Number(filtros.get('tamanho') ?? 30);
  if (
    !Number.isSafeInteger(pagina) ||
    pagina < 0 ||
    pagina > 100000 ||
    !Number.isInteger(tamanho) ||
    tamanho < 1 ||
    tamanho > 100
  )
    return resposta({ erro: 'Página inválida.' }, 400);
  // Montamos em paralelo as condições SQL e os valores que preencherão seus parâmetros.
  const condicoes: string[] = [];
  const valores: string[] = [];
  const filtro = (nome: string) => filtros.get(nome)?.trim().slice(0, 100) ?? '';
  // Apenas fragmentos definidos aqui entram no SQL. Os valores vêm por parâmetros.
  function adicionar(nome: string, expressao: string) {
    const valor = filtro(nome);
    if (valor) {
      condicoes.push(expressao);
      valores.push(valor);
    }
  }
  let consulta: string, ordem: string;
  // O mesmo mecanismo de paginação atende sites, histórico de buscas e vagas.
  if (caminho === '/api/fontes') {
    consulta = 'SELECT * FROM fontes';
    condicoes.push(filtro('situacao') === 'excluida' ? "estado='excluida'" : "estado!='excluida'");
    adicionar('nome', 'instr(lower(nome),lower(?))>0');
    adicionar('plataforma', 'plataforma=?');
    if (filtro('situacao') === 'ativa') condicoes.push('ativa=1');
    else if (filtro('situacao') === 'pausada') condicoes.push("ativa=0 AND plataforma!='pendente'");
    else adicionar('situacao', 'estado=?');
    ordem = 'criada_em DESC,id DESC';
  } else if (caminho === '/api/execucoes') {
    consulta = `SELECT e.*,(SELECT COALESCE(sum(vagas_novas),0) FROM tarefas WHERE execucao_id=e.id) AS novas FROM execucoes e`;
    // Ajustamos a data da busca ao horário de Brasília antes de compará-la ao dia escolhido.
    adicionar('data', "date(iniciada_em,'-3 hours')=?");
    ordem = 'id DESC';
  } else {
    consulta = `SELECT v.*, f.nome AS fonte_nome,f.plataforma,
 (SELECT count(*) FROM vagas outra WHERE outra.url=v.url AND outra.id<>v.id AND outra.encerrada_em IS NULL) AS repeticoes
 FROM vagas v JOIN fontes f ON f.id=v.fonte_id`;
    // O histórico consulta anúncios arquivados. A lista ativa separa os demais pela classificação.
    if (filtro('arquivadas') === '1') {
      condicoes.push('v.arquivada_em IS NOT NULL');
      ordem = 'v.arquivada_em DESC,v.id DESC';
    } else {
      const classificacao = filtro('classificacao') || 'elegivel';
      if (!['elegivel', 'pendente', 'descartada'].includes(classificacao))
        return resposta({ erro: 'Filtro inválido.' }, 400);
      condicoes.push(
        'v.classificacao=?',
        'v.arquivada_em IS NULL',
        filtro('encerradas') === '1' ? 'v.encerrada_em IS NOT NULL' : 'v.encerrada_em IS NULL',
      );
      valores.push(classificacao);
      ordem = 'v.primeira_deteccao DESC,v.id DESC';
    }
    adicionar('empresa', 'instr(lower(v.empresa),lower(?))>0');
    adicionar('titulo', 'instr(lower(v.titulo),lower(?))>0');
    adicionar('plataforma', 'f.plataforma=?');
    adicionar('modalidade', 'v.modalidade=?');
    if (filtro('noturna') === '1') condicoes.push('v.noturna=1');
    // Uma vaga remota continua elegível mesmo quando a pessoa escolheu uma UF para trabalho presencial.
    if (filtro('uf') && filtro('modalidade') !== 'remoto') {
      adicionar('uf', "(v.modalidade='remoto' OR instr(v.estados,?)>0)");
    }
    adicionar('tipo', 'v.tipo=?');
    adicionar('acompanhamento', 'v.acompanhamento=?');
    adicionar('publicacao', "date(v.publicada_em,'-3 hours')=?");
    adicionar('deteccao', "date(v.primeira_deteccao,'-3 hours')=?");
    adicionar('afirmativa', 'instr(v.marcadores,?)>0');
    if (filtro('novas') === '1') condicoes.push('v.visualizada_em IS NULL');
    if (filtro('ordem') === 'publicacao') ordem = 'v.publicada_em DESC,v.id DESC';
    if (filtro('ordem') === 'modalidade')
      ordem =
        "CASE WHEN v.modalidade='remoto' THEN 0 WHEN v.modalidade='hibrido' AND instr(v.estados,'RJ')>0 THEN 1 ELSE 2 END," +
        ordem;
    if (filtro('ordem') === 'relevancia')
      ordem =
        "(v.acompanhamento='interesse') DESC,(v.visualizada_em IS NULL) DESC,v.primeira_deteccao DESC,v.id DESC";
  }
  // Unimos os filtros ativos e calculamos quantas linhas anteriores à página devem ser puladas.
  const onde = condicoes.length ? ' WHERE ' + condicoes.join(' AND ') : '';
  return resposta(
    (
      await banco
        .prepare(consulta + onde + ' ORDER BY ' + ordem + ' LIMIT ? OFFSET ?')
        .bind(...valores, tamanho + 1, pagina * tamanho)
        .all()
    ).results,
  );
}
