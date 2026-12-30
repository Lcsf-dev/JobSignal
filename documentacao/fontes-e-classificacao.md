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
| MJV, Dataside, BRQ e Radix | Na InHire, a integração lê a lista completa e consulta detalhes dos níveis selecionados. |
| EBIX | Na Compleo, usa a rota `/Pesquisar` com paginação. Só aceita zero vagas se o portal confirmar que a lista está vazia. |
| Capgemini e IBM | Usam APIs públicas com filtro para o Brasil, paginação e limite de 500 anúncios. A IBM mantém as modalidades declaradas e deixa a modalidade pendente quando ela não é informada. |
| Foursys | Lê os cartões na página de carreiras e preserva os links do LinkedIn. Vagas que aparecem apenas no LinkedIn ficam fora da coleta. |

As consultas à InHire, Compleo, Capgemini, IBM e Foursys dispensam serviços pagos de coleta. Outros clientes da InHire e da Compleo ficam pendentes até que tenham uma integração própria.

Na Recrut.ai, os títulos são filtrados pelos níveis definidos no perfil antes das consultas de detalhe. Por isso, zero na DATUM ou INSI pode significar ausência de títulos dos níveis selecionados, mesmo havendo vagas plenas, seniores ou bancos de talentos. Esse comportamento não altera as regras de senioridade.

O portal antigo `careers.emeal.nttdata.com/s/jobs` passou a mostrar uma tabela vazia. O JobSignal consulta `careers.nttdata.com/br/pt/search-results?qcountry=Brazil`, que publica os dados da busca no HTML. A coleta percorre as páginas com o parâmetro `from` e aceita tanto o endereço antigo cadastrado quanto o novo, sempre usando o filtro de país Brasil. Uma URL fora das plataformas e caminhos reconhecidos permanece em integração pendente. Não há coletor universal para sites com login, CAPTCHA ou páginas que dependem de navegador completo; bloqueios e mudanças dos próprios sites são registrados como falha da fonte.

## Empresas da migração 0013

A [migração SQL](../migracoes/0013_empresas.sql) procura primeiro um cadastro pelo endereço ou identificador da plataforma. Se encontrar a EBIX excluída, reaproveita seu ID e histórico. Fontes pausadas continuam pausadas. A execução repetida da migração mantém um único cadastro por origem em uma instalação sem duplicatas anteriores.

| Portal | Empresas | Como o JobSignal lê a lista |
| --- | --- | --- |
| [Greenhouse](../servidor/integracoes/greenhouse.ts) | Zup Innovation, Stone, VTEX, Wellhub (Gympass) e Sezzle | Compara o tamanho da lista ao total informado pela API. |
| [Lever](../servidor/integracoes/lever.ts) | Oowlish e Swile | Avança em páginas de 20 e confere os identificadores. |
| [Compleo](../servidor/integracoes/compleo.ts) | EBIX | Confere paginação e mensagem explícita de pesquisa vazia. |
| [Recrut.ai](../servidor/integracoes/recrutai.ts) | Môre | Mantém os resumos mesmo quando nenhum nível corresponde às preferências. |
| [Gupy por empresa](../servidor/integracoes/empresa-gupy.ts) | Stefanini, Compass UOL (AI/R), Visagio, Petros, Globo e Montreal | Confere a página, o total, a empresa e os IDs dos anúncios. |
| [InHire](../servidor/integracoes/inhire.ts) | BRQ Digital Solutions e Radix | Seleciona a empresa no cabeçalho da API e monta o link oficial. |
| [Ashby](../servidor/integracoes/ashby.ts) | Nubank e Thoughtworks | Consulta o quadro público e valida o domínio e a empresa de cada link. |
| [SmartRecruiters](../servidor/integracoes/smartrecruiters.ts) | Serasa Experian | Lê o quadro brasileiro da Experian em páginas de 100. Pode incluir outras marcas do grupo. |
| [SAP SuccessFactors](../servidor/integracoes/successfactors.ts) | GFT Technologies | Segue os intervalos da categoria Brasil. As versões para celular e computador contam uma única vez. |
| [Busca da Accenture](../servidor/integracoes/accenture.ts) | Accenture | Consulta o formulário público brasileiro em páginas de 12. A candidatura segue pelo site da empresa. |

O [Nubank](https://nu.com/pt/carreiras) direciona a busca para a Ashby. A [Compass UOL](https://compass.uol/pt/carreiras/vagas/) direciona para o [quadro compartilhado da AI/R](https://aircompany.gupy.io/), que pode trazer vagas de outras marcas. Os endereços antigos informados continuam reconhecidos. A busca geral da Gupy continua separada das páginas de empresas validadas.

### Como os filtros afetam a coleta

A cada tarefa, o Worker lê as preferências atuais do D1. Os níveis ajudam a escolher quais detalhes abrir. Depois, o classificador analisa modalidade, estados, turno, área de TI, compatibilidade com o Brasil e regras de inclusão. Uma vaga com vários níveis pode corresponder a qualquer um deles. Trabalho remoto independe da UF escolhida para deslocamento. Alterar um filtro de visualização na lista de vagas não altera a pesquisa automática.

Os totais de leitura incluem anúncios de outros países quando o quadro é mundial. A falta de evidência de trabalho no Brasil gera pendência. Datas de atualização e detecção não substituem a data de publicação. As descrições são usadas para classificar, respeitando o limite de texto do sistema.

### Limites e conferência

A fila distribui até 100 fontes por lote, com uma tarefa por fonte. O banco usa duas instruções por lote de até 50 anúncios e mantém o acompanhamento pessoal. GFT e SmartRecruiters consultam até dez páginas e a Accenture até 30. Greenhouse e Ashby podem entregar um único JSON de até 6 MB com até 500 anúncios. Uma resposta incompleta, um bloqueio ou um total divergente gera falha. Não há serviço pago adicional.

Para validar uma alteração, execute `npm test`, `npm run verificar:worker` e `npm run build`. Os testes usam um banco em memória. Confira também os links públicos antes de ativar uma nova integração. Em **Histórico**, compare o total lido, as vagas novas e as falhas da consulta. Uma vaga nova pode ser descartada ou ficar pendente.

## Portais das migrações 0014 e 0015

Aplique a 0014 para armazenar os detalhes e prazos e a 0015 para cadastrar as fontes. As duas preservam os filtros salvos. Em **Configurações**, você pode ativar **Híbrido** e selecionar **RJ**. Faça outra busca para reavaliar as oportunidades. Em **Vagas**, a ordenação **Remoto e híbrido no RJ** dá prioridade às remotas, seguida pelas híbridas no RJ.

| Plataforma | Empresas |
|---|---|
| Gupy | Asaas, Omie e Gaudium / Machine |
| InHire | Olist, Nuvemshop e Contabilizei |
| Greenhouse | QuintoAndar, iFood e Wellhub |
| Ashby | Nubank e grupo Docplanner |
| Portal oficial (JobPosting) | CloudWalk / InfinitePay e RD Station (TOTVS) |

Wellhub e Nubank usam seus quadros completos. O grupo Docplanner tem uma única tarefa que lê os quadros da Doctoralia Brasil e da Docplanner, incluindo a marca Feegow. Se o mesmo código aparecer nos dois, prevalece o anúncio da Doctoralia Brasil. Uma falha em qualquer quadro interrompe a atualização do grupo.

Nesses portais, o filtro exclui suporte de hardware, redes com presença física e vagas exclusivamente presenciais fora do RJ. Dados insuficientes para confirmar nível, área ou localidade podem deixar uma vaga pendente. A lista de tecnologias depende do que o portal informa e dos termos reconhecidos no texto. Nenhuma linguagem é obrigatória. Nos portais com páginas individuais, a coleta prioriza os níveis selecionados e consulta até 30 detalhes por fonte a cada rodada.

## Inmetrics

A fonte `https://inmetrics.gupy.io/` usa o adaptador compartilhado da Gupy em [servidor/integracoes/empresa-gupy.ts](../servidor/integracoes/empresa-gupy.ts), com a plataforma `gupy` e o identificador `inmetrics`. A migração [0010_inmetrics.sql](../migracoes/0010_inmetrics.sql) cadastra a empresa ou reativa o cadastro já existente, sem duplicar a fonte.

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

Uma oportunidade ausente em duas consultas completas consecutivas deixa a lista principal. Isso se aplica a InHire, Compleo, Capgemini, IBM, NTT DATA, Lever, CI&T, páginas individuais da Gupy, Greenhouse, Ashby, CloudWalk, RD Station, SmartRecruiters, Accenture e SuccessFactors. Consultas parciais e falhas não contam como ausência. Se a vaga reaparecer com o mesmo identificador na mesma fonte e prazo válido, ela recupera a visibilidade e mantém o acompanhamento anterior.

O vencimento de um prazo explícito também retira a vaga dos alertas e da lista ativa. A opção **Somente indisponíveis** permite rever anúncios ausentes ou vencidos.

Dois anúncios com a mesma URL mantêm seus registros por fonte, recebem um aviso no cartão e não repetem o mesmo link no resumo. Endereços diferentes para uma mesma oportunidade podem continuar aparecendo.

Os detalhes individuais dependem dos níveis escolhidos. Na Gupy por empresa, InHire, Môre, Compleo, SmartRecruiters e GFT, o JobSignal abre até 30 anúncios por fonte e rodada. Os demais continuam na classificação com o resumo publicado. Na Compleo, a paginação pode reduzir esse teto para manter o total em até 40 consultas. Outros portais da Recrut.ai sinalizam erro se os detalhes selecionados ultrapassarem 30. A APInfo usa o filtro Home Office do próprio portal.
