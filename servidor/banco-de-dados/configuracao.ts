import { identificarOrigem } from '../coleta/origem.ts';
// A instalação pessoal possui uma configuração de ID 1. A credencial de envio fica em outra tabela.
import type { Configuracao, Ambiente } from '../ambiente.ts';
// Esta leitura centraliza as preferências usadas pelo painel, pela fila e pelas notificações.
export async function configuracaoAtual(db: D1Database): Promise<Configuracao> {
  const item = await db
    .prepare(
      'SELECT horario_manha, horario_noite, manha_ativa, noite_ativa, tipos, perfil, pausado, incluir_pcd, incluir_mulheres, email_remetente, email_destinatario, email_ativo, atualizado_em FROM configuracao WHERE id = 1',
    )
    .first<Configuracao>();
  // A primeira migração prepara o registro inicial. Sem ele, a busca fica sem parâmetros.
  if (!item) throw new Error('Banco sem migração inicial.');
  return item;
}

export async function sincronizarFontes(ambiente: Ambiente): Promise<void> {
  // Reavaliamos pendências quando novas integrações entram no projeto.
  // Revisamos fontes pendentes para aproveitar integrações adicionadas depois do cadastro.
  const pendentes = await ambiente.DB.prepare(
    "SELECT id,url FROM fontes WHERE plataforma='pendente' AND estado='integracao_pendente'",
  ).all<{ id: number; url: string }>();
  const atualizacoes = [];
  for (const fonte of pendentes.results) {
    try {
      const origem = identificarOrigem(fonte.url);
      // Uma plataforma reconhecida já pode ter seu identificador atualizado no banco.
      if (origem.plataforma !== 'pendente') {
        atualizacoes.push(
          ambiente.DB.prepare(
            `UPDATE fontes SET plataforma=?,identificador=?,ativa=1,estado='ativa'
 WHERE id=? AND plataforma='pendente' AND estado='integracao_pendente'
 AND NOT EXISTS (
   SELECT 1 FROM fontes f WHERE f.estado<>'excluida' AND f.plataforma=? AND f.identificador=?
   AND f.plataforma IN ('gupy','inhire','ashby','greenhouse','jobposting')
 )`,
          ).bind(
            origem.plataforma,
            origem.identificador,
            fonte.id,
            origem.plataforma,
            origem.identificador,
          ),
        );
      }
    } catch (erro) {
      console.error('Endereço inválido na fonte', fonte.id, erro);
    }
  }
  // Enviar as atualizações em grupos evita uma chamada ao banco por site.
  for (let inicio = 0; inicio < atualizacoes.length; inicio += 50)
    await ambiente.DB.batch(atualizacoes.slice(inicio, inicio + 50));
}
