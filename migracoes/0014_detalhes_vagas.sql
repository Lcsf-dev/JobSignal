-- Os portais não publicam todos os campos. Mantemos NULL quando a informação não existe.
ALTER TABLE vagas ADD COLUMN descricao TEXT;
ALTER TABLE vagas ADD COLUMN requisitos TEXT;
ALTER TABLE vagas ADD COLUMN tecnologias TEXT;
ALTER TABLE vagas ADD COLUMN contratacao TEXT;
ALTER TABLE vagas ADD COLUMN remuneracao TEXT;
ALTER TABLE vagas ADD COLUMN inscricoes_ate TEXT;
CREATE INDEX IF NOT EXISTS idx_vagas_prazo_ativo ON vagas(inscricoes_ate)
  WHERE encerrada_em IS NULL AND inscricoes_ate IS NOT NULL;
