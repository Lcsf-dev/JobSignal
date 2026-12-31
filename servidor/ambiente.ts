// Contratos usados pelo servidor. Os nomes em maiúsculas correspondem ao wrangler.jsonc.
import type { TipoVaga } from './classificacao/classificador.ts';
// A Cloudflare entrega estes recursos ao Worker. A interface descreve o que o servidor pode acessar.
export interface Ambiente {
  DB: D1Database;
  AGENDA: DurableObjectNamespace;
  FILA: Queue<{ tarefaId: number }>;
  ASSETS: Fetcher;
  // O navegador remoto é usado quando a página precisa executar JavaScript para exibir as vagas.
  BROWSER: BrowserRun;
  LIMITE_TENTATIVAS: RateLimit;
  LIMITE_API: RateLimit;
  LIMITE_ACOES: RateLimit;
  ACESSO_TOKEN?: string;
  GMAIL_APP_PASSWORD?: string;
  EMAIL_ENCRYPTION_KEY?: string;
  GMAIL_CLIENT_ID?: string;
  GMAIL_CLIENT_SECRET?: string;
  GMAIL_REFRESH_TOKEN?: string;
}

// Os campos seguem o registro do banco que alimenta as preferências e o agendamento.
export interface Configuracao {
  horario_manha: string;
  horario_noite: string;
  manha_ativa: number;
  noite_ativa: number;
  tipos: string;
  perfil: string;
  pausado: number;
  incluir_pcd: number;
  incluir_mulheres: number;
  email_remetente: string;
  email_destinatario: string;
  email_ativo: number;
  atualizado_em: string;
}

// Uma fonte reúne o endereço salvo e os dados necessários para escolher a integração.
export interface Fonte {
  id: number;
  nome: string;
  url: string;
  plataforma: string;
  identificador: string | null;
  ativa: number;
  ultima_consulta: string | null;
}

// A API consulta esta lista antes de aceitar os níveis enviados pelo formulário.
export const tiposPermitidos: TipoVaga[] = [
  'estagio',
  'trainee',
  'junior',
  'analista_junior',
  'pleno',
  'senior',
  'lider_tecnico',
];
