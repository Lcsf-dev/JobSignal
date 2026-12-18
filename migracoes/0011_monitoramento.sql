-- As linhas originais continuam disponíveis para histórico e restauração.
ALTER TABLE vagas ADD COLUMN visualizada_em TEXT;
ALTER TABLE vagas ADD COLUMN encerrada_em TEXT;
ALTER TABLE vagas ADD COLUMN ausencias INTEGER NOT NULL DEFAULT 0;
ALTER TABLE tarefas ADD COLUMN enfileirada_em TEXT;
-- A restrição UNIQUE de 0001 já mantém um índice com os mesmos campos.
DROP INDEX IF EXISTS idx_vagas_fonte;
CREATE INDEX idx_vagas_endereco ON vagas(url, notificada_em);
CREATE INDEX idx_vagas_historico ON vagas(arquivada_em DESC, id DESC);
CREATE INDEX idx_tarefas_distribuicao ON tarefas(estado, id);

-- Versões antigas confirmavam falhas de cota sem concluir a execução.
UPDATE tarefas SET estado='erro_final'
WHERE estado='erro' AND (tentativas >= 3 OR erro LIKE '%Browser time limit exceeded for today%'
  OR (tentativas >= 2 AND erro LIKE '%Browser Run%' AND (erro LIKE '%429%' OR erro LIKE '%rate limit exceeded%')));
