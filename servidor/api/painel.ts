import { type Ambiente } from '../ambiente.ts';
import { configuracaoAtual } from '../banco-de-dados/configuracao.ts';
import { proximaBusca } from '../agendamento/horarios.ts';
import { gmailConfigurado } from '../notificacoes/envio-de-mensagens.ts';
import { emailConfigurado } from '../seguranca/credenciais-de-envio.ts';
import { resposta } from './respostas.ts';

// Mostra os indicadores e as preferências sem carregar todas as listas.
export async function consultarPainel(ambiente: Ambiente): Promise<Response> {
  // Começamos pelas preferências que determinam a agenda e as opções mostradas na tela.
  const configuracao = await configuracaoAtual(ambiente.DB);
  // Promise.all aguarda consultas independentes. A ordem dos resultados acompanha a das consultas.
  const [fontes, vagas, ultima, indicadores, plataformas, ativa] = await Promise.all([
    ambiente.DB.prepare(
      `SELECT COUNT(*) AS cadastradas,
        SUM(CASE WHEN estado = 'erro' THEN 1 ELSE 0 END) AS falhas,
        SUM(CASE WHEN ativa = 1 AND plataforma != 'pendente' THEN 1 ELSE 0 END) AS ativas,
        SUM(CASE WHEN plataforma = 'pendente' THEN 1 ELSE 0 END) AS sem_integracao,
        SUM(CASE WHEN ativa = 0 AND plataforma != 'pendente' THEN 1 ELSE 0 END) AS pausadas
       FROM fontes
       WHERE estado != 'excluida'`,
    ).first<{
      falhas: number;
      cadastradas: number;
      ativas: number;
      sem_integracao: number;
      pausadas: number;
    }>(),
    ambiente.DB.prepare(
      `SELECT COUNT(*) FILTER (WHERE classificacao='elegivel') AS elegiveis,
        COUNT(*) FILTER (WHERE classificacao='pendente') AS pendentes,
        COUNT(*) FILTER (WHERE classificacao='elegivel' AND visualizada_em IS NULL) AS novas
       FROM vagas WHERE arquivada_em IS NULL AND encerrada_em IS NULL
         AND classificacao IN ('elegivel','pendente')`,
    ).first<{ elegiveis: number; pendentes: number; novas: number }>(),
    // A busca mais recente pode já ter terminado. Outra consulta identifica a busca ainda ativa.
    ambiente.DB.prepare('SELECT * FROM execucoes ORDER BY id DESC LIMIT 1').first(),
    ambiente.DB.prepare(
      `SELECT
         COUNT(*) FILTER (
           WHERE acompanhamento = 'interesse' AND encerrada_em IS NULL AND classificacao = 'elegivel'
         ) AS interesses,
         COUNT(*) FILTER (WHERE acompanhamento = 'candidatura') AS candidaturas
       FROM vagas WHERE acompanhamento IN ('interesse','candidatura')`,
    ).first(),
    ambiente.DB.prepare('SELECT DISTINCT plataforma FROM fontes ORDER BY plataforma').all<{
      plataforma: string;
    }>(),
    ambiente.DB.prepare(
      "SELECT * FROM execucoes WHERE estado IN ('pendente','em_andamento') ORDER BY id DESC LIMIT 1",
    ).first(),
  ]);
  return resposta({
    configuracao: {
      ...configuracao,
      manha_ativa: !!configuracao.manha_ativa,
      noite_ativa: !!configuracao.noite_ativa,
      perfil: JSON.parse(configuracao.perfil),
      tipos: JSON.parse(configuracao.tipos),
    },
    credencialExterna: gmailConfigurado(ambiente),
    emailConfigurado: await emailConfigurado(ambiente),
    // A previsão é recalculada com os horários atuais sempre que o painel pede o resumo.
    proximaBusca: proximaBusca(configuracao),
    fontesCadastradas: fontes?.cadastradas ?? 0,
    fontesAtivas: fontes?.ativas ?? 0,
    fontesSemIntegracao: fontes?.sem_integracao ?? 0,
    fontesPausadas: fontes?.pausadas ?? 0,
    // Quando a contagem não está disponível, o painel recebe zero.
    vagasElegiveis: vagas?.elegiveis ?? 0,
    vagasPendentes: vagas?.pendentes ?? 0,
    novas: vagas?.novas ?? 0,
    ultimaExecucao: ultima,
    execucaoAtiva: ativa,
    ...indicadores,
    fontesComErro: fontes?.falhas ?? 0,
    plataformas: plataformas.results.map((item) => item.plataforma),
  });
}
