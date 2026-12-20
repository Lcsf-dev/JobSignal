-- O endereço alternativo permite aproveitar cadastros feitos a partir do site institucional.
-- Cada fonte continua com o próprio ID, usado nas vagas, tarefas e candidaturas.
WITH empresas (nome, url, plataforma, identificador, anterior) AS (
  VALUES
    ('EBIX', 'https://ebix.compleo.com.br/', 'compleo', 'ebix', NULL),
    ('Zup Innovation', 'https://job-boards.greenhouse.io/zupinnovation', 'greenhouse', 'zupinnovation', NULL),
    ('Môre', 'https://vemsermore.jobs.recrut.ai/', 'recrutai', '*', NULL),
    ('Stone', 'https://job-boards.greenhouse.io/stone', 'greenhouse', 'stone', NULL),
    ('VTEX', 'https://job-boards.greenhouse.io/vtex', 'greenhouse', 'vtex', NULL),
    ('Wellhub', 'https://job-boards.greenhouse.io/gympass', 'greenhouse', 'gympass', NULL),
    ('Sezzle', 'https://job-boards.greenhouse.io/sezzle', 'greenhouse', 'sezzle', NULL),
    ('Oowlish', 'https://jobs.lever.co/oowlish', 'lever', 'oowlish', NULL),
    ('Swile', 'https://jobs.lever.co/swile', 'lever', 'swile', NULL),
    ('Nubank', 'https://jobs.ashbyhq.com/nubank', 'ashby', 'nubank', 'https://job-boards.greenhouse.io/nubank'),
    ('Stefanini', 'https://stefanini.gupy.io/', 'gupy', 'stefanini', NULL),
    ('GFT Technologies', 'https://jobs.gft.com/go/brazil/4412501/', 'successfactors', '4412501', NULL),
    ('Accenture', 'https://www.accenture.com/br-pt/careers/jobsearch', 'accenture', 'br-pt', NULL),
    ('Compass UOL (AI/R)', 'https://aircompany.gupy.io/', 'gupy', 'aircompany', 'https://compassuol.gupy.io/'),
    ('Serasa Experian', 'https://www.serasaexperian.com.br/carreiras', 'smartrecruiters', 'Experian', NULL),
    ('BRQ Digital Solutions', 'https://brq.inhire.app/vagas', 'inhire', 'brq', 'https://www.brq.com/carreiras'),
    ('Radix', 'https://radix.inhire.app/vagas', 'inhire', 'radix', 'https://radixeng.com.br/pessoas-e-carreiras'),
    ('Visagio', 'https://visagio.gupy.io/', 'gupy', 'visagio', NULL),
    ('Petros', 'https://petros.gupy.io/', 'gupy', 'petros', NULL),
    ('Globo', 'https://globo.gupy.io/', 'gupy', 'globo', NULL),
    ('Montreal', 'https://montreal.gupy.io/', 'gupy', 'montreal', NULL),
    ('Thoughtworks', 'https://www.thoughtworks.com/pt-br/careers/jobs', 'ashby', 'thoughtworks', NULL)
),
-- Ignoramos a barra final, parâmetros de campanha e âncoras como #openings.
cadastros AS (
  SELECT *, rtrim(substr(url, 1, min(instr(url || '?', '?'), instr(url || '#', '#')) - 1), '/') AS endereco
  FROM fontes
),
correspondencias AS (
  SELECT e.*, (
    SELECT f.id FROM cadastros f
    WHERE f.endereco IN (rtrim(e.url, '/'), rtrim(e.anterior, '/'))
       OR (e.plataforma IN ('greenhouse', 'lever', 'inhire', 'gupy', 'ashby')
           AND f.plataforma = e.plataforma AND f.identificador = e.identificador)
    ORDER BY f.id LIMIT 1
  ) AS existente
  FROM empresas e
)
INSERT INTO fontes (nome, url, plataforma, identificador, ativa, estado)
SELECT c.nome, coalesce(f.url, c.url), c.plataforma, c.identificador, 1, 'ativa'
FROM correspondencias c LEFT JOIN fontes f ON f.id = c.existente
WHERE f.id IS NULL OR f.estado IN ('integracao_pendente', 'excluida')
   OR f.plataforma <> c.plataforma OR f.identificador IS NOT c.identificador
-- Ao retornar, a EBIX mantém o histórico. Fontes pausadas pelo usuário permanecem pausadas.
ON CONFLICT(url) DO UPDATE SET
  plataforma = excluded.plataforma,
  identificador = excluded.identificador,
  ativa = CASE WHEN fontes.estado IN ('integracao_pendente', 'excluida') THEN 1 ELSE fontes.ativa END,
  estado = CASE WHEN fontes.estado IN ('integracao_pendente', 'excluida') THEN 'ativa' ELSE fontes.estado END,
  ultimo_erro = CASE WHEN fontes.estado IN ('integracao_pendente', 'excluida') THEN NULL ELSE fontes.ultimo_erro END;
