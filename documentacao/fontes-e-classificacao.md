# Fontes e classificação

## 🔗 Cadastro de sites

Informe o nome da empresa e a URL da **página que lista suas vagas**. Exemplos de formato:

- `https://jobs.lever.co/empresa`
- `https://job-boards.greenhouse.io/empresa`

Greenhouse e Lever usam as APIs públicas das plataformas. A página de carreiras da CI&T é consultada pela API pública do Lever, com paginação. Também há adaptadores para CWI e listagens públicas da Recrut.ai e da Remotar. A Remotar fornece uma data de cadastro, que é exibida separada da primeira detecção feita pelo JobSignal. Listagens públicas de Gupy, InfoJobs, Catho, APInfo, Nerdin, GeekHunter e Vagas.com têm extratores próprios; a APInfo é pesquisada pelo filtro Home Office.

A Catho é consultada somente pela listagem HTML pública. Não há chamada à GeckoAPI nem ao Browser Run para essa fonte, inclusive quando uma chave Gecko antiga estiver configurada. Bloqueios como HTTP 403 são registrados como falha, sem substituir o resultado por uma lista vazia. A APInfo continua usando o Browser Run para aplicar Home Office e coletar os cartões exibidos. As chamadas do Browser Run são espaçadas por um limitador persistido no D1 do JobSignal para evitar concorrência entre as fontes deste projeto.

MJV, Dataside e EBIX têm integrações específicas para seus portais InHire e Compleo; outros clientes dessas plataformas continuam pendentes. MJV e Dataside fornecem a listagem completa e os detalhes dos níveis selecionados; a EBIX usa `/Pesquisar` com paginação e aceita zero somente quando o portal confirma que não há resultados. Capgemini usa a API pública indicada pelo próprio site e IBM usa sua API pública de busca, ambas filtradas para Brasil e limitadas a 500 anúncios. A IBM deixa pendente a modalidade quando ela não é informada; híbrido e presencial são preservados quando declarados. A Foursys é coletada diretamente dos cartões da página de carreiras, sem consultar o LinkedIn: a integração não representa todas as vagas que possam existir no LinkedIn. Essas cinco integrações não dependem de serviços pagos de coleta.

Na Recrut.ai, os títulos são filtrados pelos níveis definidos no perfil antes das consultas de detalhe. Por isso, zero na DATUM ou INSI pode significar ausência de títulos dos níveis selecionados, mesmo havendo vagas plenas, seniores ou bancos de talentos. Esse comportamento não altera as regras de senioridade.

O portal antigo `careers.emeal.nttdata.com/s/jobs` passou a mostrar uma tabela vazia. O JobSignal consulta `careers.nttdata.com/br/pt/search-results?qcountry=Brazil`, que publica os dados da busca no HTML. A coleta percorre as páginas com o parâmetro `from` e aceita tanto o endereço antigo cadastrado quanto o novo, sempre usando o filtro de país Brasil. Uma URL fora das plataformas e caminhos reconhecidos permanece em integração pendente. Não há coletor universal para sites com login, CAPTCHA ou páginas que dependem de navegador completo; bloqueios e mudanças dos próprios sites são registrados como falha da fonte.

## 🎯 Elegibilidade

O título é usado para identificar estágio, trainee, júnior, analista júnior, pleno, sênior e Tech Lead, incluindo variações de acento e abreviação. O texto da vaga ajuda a verificar a área de TI, a modalidade e o turno e a possibilidade de trabalhar residindo no Brasil.

Os resultados possíveis são:

| Estado | Significado |
|---|---|
| Elegível | Os critérios escolhidos e as regras fixas estão confirmados no anúncio. |
| Pendente | O anúncio não informa tudo o que é necessário. |
| Descartada | Há incompatibilidade clara ou o tipo foi desativado. |

As vagas pendentes não são apresentadas como elegíveis. Vagas descartadas pela classificação automática podem ser consultadas na aba **Descartadas**, que mostra o motivo e a evidência de modalidade/localidade identificada. Na aba de elegíveis, as ações de acompanhamento são diretas. **Tenho interesse** mantém a vaga no painel. **Me candidatei** e **Descartar** movem o registro para o **Histórico de vagas** e não voltam às elegíveis em consultas futuras. O usuário pode restaurar uma vaga do histórico, redefinindo seu acompanhamento para **Nova**. Vagas explicitamente afirmativas para PcD ou mulheres recebem marcadores e têm opções próprias em Configurações; as opções são aplicadas ao consultar a fonte novamente. A análise automática não substitui a leitura do anúncio original antes de se candidatar. Alterações nas opções de tipo serão aplicadas às vagas ao serem consultadas novamente.

## 🧩 Ampliar integrações

Cada nova plataforma deve ser reconhecida em `servidor/coleta/origem.ts`, com adaptador próprio em `servidor/integracoes/` e ligação em `servidor/coleta/fontes.ts`. Valide a URL, use APIs públicas quando disponíveis, limite o tamanho da resposta e normalize identificador, título, empresa, link e localização. Fontes com muitos resultados precisam de paginação antes de serem habilitadas. Mantenha consultas sem autenticação indevida e respeite respostas de erro das plataformas. As páginas públicas podem mudar; confira erros e resultados no histórico antes de confiar numa nova integração.

## Ausência e duplicidade

Uma oportunidade ausente em duas consultas completas consecutivas deixa a lista principal. A opção **Somente ausentes** permite revê-la. Isso se aplica a InHire, Compleo, Capgemini, IBM, NTT DATA, Lever, CI&T e Inmetrics. As demais fontes podem entregar listagens parciais. A ausência nesses portais não permite inferir encerramento. Se a vaga reaparecer com o mesmo identificador na mesma fonte, ela recupera a visibilidade e mantém o acompanhamento anterior.

Dois anúncios com a mesma URL mantêm seus registros por fonte, recebem um aviso no cartão e não repetem o mesmo link no resumo. Endereços diferentes para uma mesma oportunidade podem continuar aparecendo.

A escolha de níveis amplia a quantidade de páginas de detalhe. Inmetrics, InHire, Compleo e Recrut.ai limitam essas consultas a 30 por rodada e sinalizam erro ao ultrapassar o limite. A APInfo continua limitada ao filtro Home Office do portal.
