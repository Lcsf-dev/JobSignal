-- A pausa geral não altera a seleção de horários já salva.
ALTER TABLE configuracao ADD COLUMN manha_ativa INTEGER NOT NULL DEFAULT 1 CHECK (manha_ativa IN (0,1));
ALTER TABLE configuracao ADD COLUMN noite_ativa INTEGER NOT NULL DEFAULT 1 CHECK (noite_ativa IN (0,1));

CREATE INDEX idx_execucoes_abertas ON execucoes(id)
  WHERE estado IN ('pendente','em_andamento');
CREATE INDEX idx_execucoes_email ON execucoes(email_estado, id)
  WHERE estado='concluida' AND email_estado IN ('pendente','erro','enviando','configuracao_pendente','desativado');
CREATE INDEX idx_vagas_ativas ON vagas(classificacao, arquivada_em, encerrada_em, visualizada_em)
  WHERE arquivada_em IS NULL AND encerrada_em IS NULL AND classificacao IN ('elegivel','pendente');
CREATE INDEX idx_vagas_acompanhadas ON vagas(acompanhamento, classificacao, encerrada_em)
  WHERE acompanhamento IN ('interesse','candidatura');
