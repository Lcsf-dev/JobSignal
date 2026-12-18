// Contratos usados pelo servidor. Os nomes em maiúsculas correspondem ao wrangler.jsonc.
import type { TipoVaga } from './classificacao/classificador.ts';
export interface Ambiente {
  DB: D1Database;
  FILA: Queue<{ tarefaId: number }>;
  ASSETS: Fetcher;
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

export interface Configuracao {
  horario_manha: string;
  horario_noite: string;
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

export interface Fonte {
  id: number;
  nome: string;
  url: string;
  plataforma: string;
  identificador: string | null;
  ativa: number;
  ultima_consulta: string | null;
}

export const tiposPermitidos: TipoVaga[] = [
  'estagio',
  'trainee',
  'junior',
  'analista_junior',
  'pleno',
  'senior',
  'lider_tecnico',
];
