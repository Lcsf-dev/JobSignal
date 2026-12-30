import { preservarIdsCapgemini } from '../integracoes/capgemini.ts';
import type { Ambiente, Fonte } from '../ambiente.ts';
import { configuracaoAtual } from '../banco-de-dados/configuracao.ts';
import { gravarVagas } from '../banco-de-dados/vagas.ts';
import { identificarOrigem } from '../coleta/origem.ts';
import { coletarVagas } from '../coleta/fontes.ts';
import { RestricaoApinfo } from '../integracoes/apinfo.ts';
import { reservarChamadaBrowserRun } from './limite-navegador.ts';
import { concluirTarefa } from './execucoes.ts';
// Reservar antes de consultar evita que duas entregas da mesma mensagem processem a fonte juntas.
export async function processarTarefa(ambiente: Ambiente, tarefaId: number): Promise<void> {
  // A mensagem identifica a tarefa. A consulta recupera também o cadastro atual da fonte.
  const tarefa = await ambiente.DB.prepare(
    `SELECT t.id, t.execucao_id, t.estado, t.tentativas, f.id AS fonte_id, f.nome, f.url, f.plataforma, f.identificador, f.ativa, f.ultima_consulta
    FROM tarefas t JOIN fontes f ON f.id = t.fonte_id WHERE t.id = ?`,
  )
    .bind(tarefaId)
    .first<Fonte & { execucao_id: number; estado: string; tentativas: number; fonte_id: number }>();
  if (
    !tarefa ||
    ['concluida', 'ignorada', 'erro_final'].includes(tarefa.estado) ||
    tarefa.tentativas >= 3
  )
    return;
  // Reservar com uma condição no banco evita que duas entregas processem a mesma tarefa juntas.
  const reservado = await ambiente.DB.prepare(
    `UPDATE tarefas SET estado = 'em_execucao', tentativas = tentativas + 1, iniciada_em = CURRENT_TIMESTAMP
    WHERE id = ? AND estado IN ('pendente','enfileirada','erro') AND tentativas < 3`,
  )
    .bind(tarefaId)
    .run();
  if (!reservado.meta.changes) return;
  // Uma fonte pode ter sido pausada ou alterada depois de a busca entrar na fila.
  if (!tarefa.ativa || tarefa.plataforma === 'pendente') {
    await concluirTarefa(
      ambiente,
      tarefaId,
      tarefa.execucao_id,
      'ignorada',
      'Fonte pausada ou sem integração.',
      0,
      0,
    );
    return;
  }
  let lidas = 0;
  let novas = 0;
  try {
    // Confirmamos a origem e lemos o perfil antes de pedir os anúncios ao site.
    const origem = identificarOrigem(tarefa.url);
    const configuracao = await configuracaoAtual(ambiente.DB);
    // A Nerdin distribui as consultas de detalhes entre buscas. Ao mudar o perfil, reavaliamos
    // os anúncios sem reaproveitar decisões tomadas com preferências anteriores.
    const anterioresNerdin =
      origem.plataforma === 'nerdin'
        ? await ambiente.DB.prepare(
            `SELECT id_externo FROM vagas
       WHERE fonte_id=? AND publicada_em IS NOT NULL AND encerrada_em IS NULL
       AND ultima_confirmacao > ? ORDER BY ultima_confirmacao`,
          )
            .bind(tarefa.fonte_id, configuracao.atualizado_em)
            .all<{ id_externo: string }>()
        : undefined;
    const vagas = await coletarVagas(
      origem,
      tarefa.nome,
      ambiente.BROWSER,
      () => reservarChamadaBrowserRun(ambiente.DB),
      JSON.parse(configuracao.tipos),
      anterioresNerdin
        ? {
            perfil: JSON.parse(configuracao.perfil),
            anteriores: new Map(
              anterioresNerdin.results.map((vaga, indice) => [vaga.id_externo, indice]),
            ),
          }
        : undefined,
    );

    if (origem.plataforma === 'capgemini' && vagas.length) {
      const anteriores = await ambiente.DB.prepare(
        'SELECT id_externo, url FROM vagas WHERE fonte_id=?',
      )
        .bind(tarefa.fonte_id)
        .all<{ id_externo: string; url: string }>();
      preservarIdsCapgemini(vagas, anteriores.results);
    }
    // Só uma coleta considerada completa permite registrar que um anúncio antigo deixou de aparecer.
    const completa =
      [
        'inhire',
        'compleo',
        'capgemini',
        'ibm',
        'nttdata',
        'lever',
        'ciandt',
        'accenture',
        'smartrecruiters',
        'successfactors',
        'ashby',
        'greenhouse',
        'jobposting',
      ].includes(origem.plataforma) ||
      (origem.plataforma === 'gupy' && !!origem.identificador);
    ({ lidas, novas } = await gravarVagas(
      ambiente.DB,
      tarefa.fonte_id,
      vagas,
      configuracao,
      completa && !vagas.parcial,
    ));
    lidas += vagas.preservadas ?? 0;
    // Depois da gravação, atualizamos o estado da fonte e os totais vistos no histórico.
    await ambiente.DB.prepare(
      `UPDATE fontes SET estado = 'ativa', ultima_tentativa = CURRENT_TIMESTAMP, ultima_consulta = CURRENT_TIMESTAMP,
      ultimo_erro = NULL, total_vagas = ? WHERE id = ? AND ativa=1`,
    )
      .bind(lidas, tarefa.fonte_id)
      .run();
    await concluirTarefa(ambiente, tarefaId, tarefa.execucao_id, 'concluida', null, lidas, novas);
  } catch (erro) {
    // Se a coleta falha, registramos o erro no site para ajudar na investigação.
    const mensagem = erro instanceof Error ? erro.message.slice(0, 250) : 'Erro desconhecido.';
    await ambiente.DB.prepare(
      `UPDATE fontes SET estado = 'erro', ultima_tentativa = CURRENT_TIMESTAMP, ultimo_erro = ? WHERE id = ? AND ativa=1`,
    )
      .bind(mensagem, tarefa.fonte_id)
      .run();
    // Uma cota diária esgotada exige tratamento diferente de um limite temporário de chamadas.
    const erroBrowserRun = /Browser Run/i.test(mensagem);
    const cotaDiariaEsgotada =
      erroBrowserRun && /Browser time limit exceeded for today/i.test(mensagem);
    const limiteDeChamadas = /HTTP\s*429|rate limit exceeded/i.test(mensagem);
    // Repetir um bloqueio do portal em poucos segundos só consumiria mais cota.
    const maximoTentativas =
      erro instanceof RestricaoApinfo || cotaDiariaEsgotada ? 1 : limiteDeChamadas ? 2 : 3;
    const repetir = tarefa.tentativas + 1 < maximoTentativas;
    await concluirTarefa(
      ambiente,
      tarefaId,
      tarefa.execucao_id,
      repetir ? 'erro' : 'erro_final',
      mensagem,
      lidas,
      novas,
    );
    // Ao lançar o erro de novo, avisamos a entrada do Worker que a mensagem precisa voltar à fila.
    if (repetir) throw new Error(mensagem);
  }
}
