# Fontes e classificação

## 🔗 Cadastro de sites

Informe o nome da empresa e a URL da **página que lista suas vagas**. Exemplos de formato:

- `https://jobs.lever.co/empresa`
- `https://job-boards.greenhouse.io/empresa`

Greenhouse e Lever usam as APIs públicas das plataformas. A página de carreiras da CI&T é consultada pela API pública do Lever, com paginação. Também há adaptadores para CWI e listagens públicas da Recrut.ai e da Remotar. A Remotar fornece uma data de cadastro, que é exibida separada da primeira detecção feita pelo JobSignal. Listagens públicas de Gupy, InfoJobs, Catho, APInfo, Nerdin, GeekHunter e Vagas.com têm extratores próprios; a APInfo é pesquisada pelo filtro Home Office.

| Fonte | Como a consulta funciona |
| --- | --- |
| Catho | Lê diretamente a listagem HTML pública e mantém os identificadores dos anúncios para preservar o histórico. Bloqueios como HTTP 403 geram falha. A integração dispensa Browser Run e GeckoAPI, mesmo se ainda houver uma chave antiga configurada. |
| APInfo | Usa o Browser Run para marcar Home Office e ler os cartões. Um registro no D1 espaça as chamadas das tarefas que usam o navegador. |
| MJV e Dataside | Na InHire, a integração lê a lista completa e consulta detalhes dos níveis selecionados. |
| EBIX | Na Compleo, usa a rota `/Pesquisar` com paginação. Só aceita zero vagas se o portal confirmar que a lista está vazia. |
| Capgemini e IBM | Usam APIs públicas com filtro para o Brasil, paginação e limite de 500 anúncios. A IBM mantém as modalidades declaradas e deixa a modalidade pendente quando ela não é informada. |
| Foursys | Lê os cartões na página de carreiras e preserva os links do LinkedIn. Vagas que aparecem apenas no LinkedIn ficam fora da coleta. |

As consultas à InHire, Compleo, Capgemini, IBM e Foursys dispensam serviços pagos de coleta. Outros clientes da InHire e da Compleo ficam pendentes até que tenham uma integração própria.

Na Recrut.ai, os títulos são filtrados pelos níveis definidos no perfil antes das consultas de detalhe. Por isso, zero na DATUM ou INSI pode significar ausência de títulos dos níveis selecionados, mesmo havendo vagas plenas, seniores ou bancos de talentos. Esse comportamento não altera as regras de senioridade.

O portal antigo `careers.emeal.nttdata.com/s/jobs` passou a mostrar uma tabela vazia. O JobSignal consulta `careers.nttdata.com/br/pt/search-results?qcountry=Brazil`, que publica os dados da busca no HTML. A coleta percorre as páginas com o parâmetro `from` e aceita tanto o endereço antigo cadastrado quanto o novo, sempre usando o filtro de país Brasil. Uma URL fora das plataformas e caminhos reconhecidos permanece em integração pendente. Não há coletor universal para sites com login, CAPTCHA ou páginas que dependem de navegador completo; bloqueios e mudanças dos próprios sites são registrados como falha da fonte.

## Inmetrics

A fonte `https://inmetrics.gupy.io/` usa o adaptador específico em [servidor/integracoes/inmetrics.ts](../servidor/integracoes/inmetrics.ts), com a plataforma `gupy` e o identificador `inmetrics`. A migração [0010_inmetrics.sql](../migracoes/0010_inmetrics.sql) cadastra a empresa ou reativa o cadastro já existente, sem duplicar a fonte.

O HTML público contém a lista completa em `props.pageProps.jobs`, mesmo quando a interface mostra dez anúncios por página. A coleta compara a quantidade recebida com o total exibido e recusa resultados parciais, duplicados ou acima de 500 anúncios. Se o formato do portal mudar, a fonte registra erro em vez de assumir que não há vagas.

Os detalhes dos títulos que correspondem aos níveis selecionados no perfil são consultados no próprio portal, com limite de 30 consultas por execução. Modalidade, país, descrição e data de publicação são preservados quando informados. Os filtros existentes continuam decidindo quais vagas são elegíveis. A classificação ocorre após a coleta.

A integração utiliza apenas páginas públicas, sem Browser Run ou serviços pagos de coleta.

## 🎯 Elegibilidade

O título é usado para identificar estágio, trainee, júnior, analista júnior, pleno, sênior e Tech Lead, incluindo variações de acento e abreviação. O texto da vaga ajuda a verificar a área de TI, a modalidade e o turno e a possibilidade de trabalhar residindo no Brasil.

Os resultados possíveis são:

| Estado | Significado |
|---|---|
| Elegível | Os critérios escolhidos e as regras fixas estão confirmados no anúncio. |
| Pendente | O anúncio não informa tudo o que é necessário. |
| Descartada | Há incompatibilidade clara ou o tipo foi desativado. |

Em **Descartadas**, confira o motivo da classificação e os dados de modalidade e localidade identificados. O [guia das listas](guia-inicial.md#o-que-aparece-em-cada-lista) explica como registrar interesse, acompanhar candidaturas e restaurar vagas do histórico.

Vagas explicitamente afirmativas para PcD ou mulheres recebem marcadores e têm opções próprias em **Configurações**. Mudanças nessas opções ou nos níveis de experiência passam a valer para um anúncio quando a fonte é consultada novamente. Leia o anúncio original antes de se candidatar.

## 🧩 Ampliar integrações

Cada nova plataforma deve ser reconhecida em `servidor/coleta/origem.ts`, com adaptador próprio em `servidor/integracoes/` e ligação em `servidor/coleta/fontes.ts`. Valide a URL, use APIs públicas quando disponíveis, limite o tamanho da resposta e normalize identificador, título, empresa, link e localização. Fontes com muitos resultados precisam de paginação antes de serem habilitadas. Mantenha consultas sem autenticação indevida e respeite respostas de erro das plataformas. As páginas públicas podem mudar; confira erros e resultados no histórico antes de confiar numa nova integração.

## Ausência e duplicidade

Uma oportunidade ausente em duas consultas completas consecutivas deixa a lista principal. A opção **Somente ausentes** permite revê-la. Isso se aplica a InHire, Compleo, Capgemini, IBM, NTT DATA, Lever, CI&T e Inmetrics. As demais fontes podem entregar listagens parciais. A ausência nesses portais não permite inferir encerramento. Se a vaga reaparecer com o mesmo identificador na mesma fonte, ela recupera a visibilidade e mantém o acompanhamento anterior.

Dois anúncios com a mesma URL mantêm seus registros por fonte, recebem um aviso no cartão e não repetem o mesmo link no resumo. Endereços diferentes para uma mesma oportunidade podem continuar aparecendo.

A escolha de níveis amplia a quantidade de páginas de detalhe. Inmetrics, InHire, Compleo e Recrut.ai limitam essas consultas a 30 por rodada e sinalizam erro ao ultrapassar o limite. A APInfo continua limitada ao filtro Home Office do portal.
