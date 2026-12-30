-- O monitoramento reutiliza os identificadores do cadastro. Uma fonte corresponde a um quadro
-- ou a um grupo cujas vagas compartilham o mesmo identificador de candidatura.
WITH portais(nome, url, plataforma, identificador, alternativo) AS (
  VALUES
    ('Asaas', 'https://asaas.gupy.io/', 'gupy', 'asaas', NULL),
    ('Omie', 'https://carreirasomie.gupy.io/', 'gupy', 'carreirasomie', NULL),
    ('Olist', 'https://olist.inhire.app/vagas', 'inhire', 'olist', 'https://carreira.inhire.com.br/carreiras-olist'),
    ('Nuvemshop', 'https://nuvemshop-tiendanube.inhire.app/vagas', 'inhire', 'nuvemshop-tiendanube', 'https://www.nuvemshop.com.br/trabalhe-na-nuvemshop'),
    ('Contabilizei', 'https://contabilizei.inhire.app/vagas', 'inhire', 'contabilizei', 'https://carreira.inhire.com.br/carreiras/contabilizei'),
    ('QuintoAndar', 'https://job-boards.greenhouse.io/quintoandar', 'greenhouse', 'quintoandar', 'https://carreiras.quintoandar.com.br/vagas-abertas'),
    ('iFood', 'https://job-boards.greenhouse.io/ifoodcarreiras', 'greenhouse', 'ifoodcarreiras', 'https://boards.greenhouse.io/ifoodcarreiras'),
    ('Nubank', 'https://jobs.ashbyhq.com/nubank', 'ashby', 'nubank', 'https://nu.com/pt/carreiras/departamentos/engineering'),
    ('Wellhub', 'https://job-boards.greenhouse.io/gympass', 'greenhouse', 'gympass', 'https://boards.greenhouse.io/gympass'),
    ('CloudWalk / InfinitePay', 'https://lp.cloudwalk.io/jobs', 'jobposting', 'cloudwalk', NULL),
    ('Feegow / Docplanner / Doctoralia Brasil', 'https://jobs.ashbyhq.com/docplanner', 'ashby', 'docplanner', 'https://jobs.ashbyhq.com/doctoralia-brasil'),
    ('Gaudium / Machine', 'https://gaudium.gupy.io/', 'gupy', 'gaudium', NULL),
    ('RD Station', 'https://www.rdstation.com/trabalhe-conosco/', 'jobposting', 'rdstation', NULL)
),
cadastros AS (
  SELECT *, rtrim(substr(url, 1, min(instr(url || '?', '?'), instr(url || '#', '#')) - 1), '/') AS endereco
  FROM fontes
),
correspondencias AS (
  SELECT p.*, (
    SELECT f.id FROM cadastros f
    WHERE f.endereco IN (rtrim(p.url, '/'), p.alternativo)
       OR (f.plataforma = p.plataforma AND f.identificador = p.identificador)
    ORDER BY f.ativa DESC, f.id LIMIT 1
  ) AS existente
  FROM portais p
)
INSERT INTO fontes (nome, url, plataforma, identificador, ativa, estado)
SELECT c.nome, coalesce(f.url, c.url), c.plataforma, c.identificador, 1, 'ativa'
FROM correspondencias c LEFT JOIN fontes f ON f.id = c.existente
WHERE f.id IS NULL OR f.estado = 'integracao_pendente'
ON CONFLICT(url) DO UPDATE SET
  plataforma=excluded.plataforma, identificador=excluded.identificador,
  ativa=1, estado='ativa', ultimo_erro=NULL
WHERE fontes.estado='integracao_pendente';
