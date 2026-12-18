-- Mantém a preferência remota das instalações existentes. Os anúncios antigos
-- recebem suas características na próxima consulta da respectiva fonte.
ALTER TABLE configuracao ADD COLUMN perfil TEXT NOT NULL DEFAULT '{"modalidades":["remoto"],"noturnas":false,"estados":[]}';
ALTER TABLE vagas ADD COLUMN modalidade TEXT;
ALTER TABLE vagas ADD COLUMN noturna INTEGER;
ALTER TABLE vagas ADD COLUMN estados TEXT NOT NULL DEFAULT '';
