import { identificarOrigem } from '../coleta/origem.ts';
// A instalação pessoal possui uma configuração de ID 1. A credencial de envio fica em outra tabela.
import type { Configuracao, Ambiente } from '../ambiente.ts';
export async function configuracaoAtual(db: D1Database): Promise<Configuracao> {
  const item = await db
    .prepare(
      'SELECT horario_manha, horario_noite, tipos, perfil, pausado, incluir_pcd, incluir_mulheres, email_remetente, email_destinatario, email_ativo, atualizado_em FROM configuracao WHERE id = 1',
    )
    .first<Configuracao>();
  if (!item) throw new Error('Banco sem migração inicial.');
  return item;
}

export async function sincronizarFontes(ambiente: Ambiente): Promise<void> {
  // Reavaliamos pendências quando novas integrações entram no projeto.
  const pendentes = await ambiente.DB.prepare(
    "SELECT id,url FROM fontes WHERE plataforma='pendente' AND estado='integracao_pendente'",
  ).all<{ id: number; url: string }>();
  const atualizacoes = [];
  for (const fonte of pendentes.results) {
    try {
      const origem = identificarOrigem(fonte.url);
      if (origem.plataforma !== 'pendente') {
        atualizacoes.push(
          ambiente.DB.prepare(
            `UPDATE fontes SET plataforma=?,identificador=?,ativa=1,estado='ativa'
 WHERE id=? AND plataforma='pendente' AND estado='integracao_pendente'`,
          ).bind(origem.plataforma, origem.identificador, fonte.id),
        );
      }
    } catch (erro) {
      console.error('Endereço inválido na fonte', fonte.id, erro);
    }
  }
  for (let inicio = 0; inicio < atualizacoes.length; inicio += 50)
    await ambiente.DB.batch(atualizacoes.slice(inicio, inicio + 50));
}
