-- Os portais não publicam todos os campos. Mantemos NULL quando a informação não existe.
ALTER TABLE vagas ADD COLUMN descricao TEXT;
ALTER TABLE vagas ADD COLUMN requisitos TEXT;
ALTER TABLE vagas ADD COLUMN tecnologias TEXT;
ALTER TABLE vagas ADD COLUMN contratacao TEXT;
ALTER TABLE vagas ADD COLUMN remuneracao TEXT;
ALTER TABLE vagas ADD COLUMN inscricoes_ate TEXT;
