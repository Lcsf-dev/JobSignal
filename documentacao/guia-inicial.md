# Como o JobSignal funciona

[Uso do painel](#acompanhe-uma-busca-do-início-ao-fim) · [Mapa dos arquivos](#onde-encontrar-cada-parte-do-código) · [Migrações](#como-o-banco-mudou-em-cada-migração) · [Acesso e privacidade](#acesso-e-privacidade)

## Acompanhe uma busca do início ao fim

Imagine que você quer trabalhar remotamente no Brasil e aceita comparecer ao escritório no Rio de Janeiro e em São Paulo.

1. Abra **Configurações**, selecione os níveis desejados, marque **Remoto**, **Híbrido** e **Presencial**, escolha RJ e SP e salve. Se você aceitar apenas trabalho remoto, pode deixar as outras modalidades desmarcadas.
2. Em **Sites**, cadastre a página que lista as vagas. Quando você sair do campo de endereço, o painel mostrará se reconhece a integração. O cadastro só é gravado ao confirmar.
3. Use **Consultar agora** para uma única fonte ou **Buscar agora** no painel para consultar as fontes ativas. Pausar as buscas automáticas mantém a consulta manual disponível.
4. O servidor cria uma execução. Cada site recebe uma tarefa na fila. Isso permite fechar a página enquanto o servidor trabalha.
5. Cada integração converte a resposta de um portal para o mesmo conjunto de informações. O classificador avalia nível, área, modalidade, turno, localização e filtros afirmativos.
6. O banco identifica a oportunidade pelo par formado pela fonte e pelo identificador original. O acompanhamento é preservado em consultas futuras.
7. Ao finalizar, o servidor reúne as vagas elegíveis ainda não notificadas. A reserva de envio evita que duas execuções usem o mesmo anúncio. Se a entrega não puder ser confirmada, confira a caixa de enviados antes de pensar em reenviar.
8. O painel mostra o andamento. Em **Histórico de buscas**, você pode abrir uma execução e conferir as falhas por fonte.

## O que aparece em cada lista

| Exemplo para o perfil acima | Resultado esperado |
| --- | --- |
| Desenvolvedor Pleno remoto no Brasil, com sede em Minas Gerais | Elegível se Pleno estiver marcado |
| Analista de Sistemas Sênior híbrido em SP | Elegível se Sênior estiver marcado |
| Tech Lead presencial na Bahia | Descartada por estado |
| Vaga presencial sem UF identificável | Pendente quando há restrição de estados e os outros critérios são atendidos |
| Vaga sem confirmação da jornada noturna | Pendente se o perfil exigir turno noturno e os demais critérios forem atendidos |

O selo **Nova** indica que o anúncio ainda não foi aberto nem recebeu uma ação de acompanhamento. O envio de e-mail é registrado separadamente. Em **Vagas**, abra os filtros para procurar empresa, título ou turno. **Mais filtros** permite pesquisar por datas, plataforma, ação de acompanhamento e outras características.

O botão **Me candidatei** registra a sua ação. Faça a candidatura no portal da empresa. **Descartar** e **Me candidatei** movem o anúncio para o histórico. Você pode desfazer a última ação ou restaurar uma vaga depois. Já **Descartadas** reúne as exclusões automáticas do classificador.

## Onde encontrar cada parte do código

| Caminho | O que observar |
| --- | --- |
| [Entrada da interface](../interface/principal.ts) | Inicia o Angular e carrega o componente principal. |
| [Estrutura das telas](../interface/aplicacao/aplicacao.html) | Decide se mostra o acesso ou a página selecionada. |
| [Páginas](../interface/aplicacao/paginas/) | Os arquivos HTML exibem informações e os arquivos TypeScript respondem às ações. |
| [Componentes](../interface/aplicacao/componentes/) | Cartões, paginação e ícones reutilizados. |
| [Sessão](../interface/aplicacao/servicos/sessao.ts) | Os sinais guardam dados que mudam e avisam a tela quando ela deve ser atualizada. |
| [Comunicação](../interface/aplicacao/nucleo/comunicacao.ts) | Envia a chave ao servidor, trata o tempo de espera e interrompe pedidos ao sair. |
| [Entrada do servidor](../servidor/entrada.ts) | Recebe requisições, horários e tarefas da fila. |
| [Rotas](../servidor/api/rotas.ts) | Valida o acesso e encaminha cada pedido. |
| [Agenda](../servidor/agendamento/horarios.ts) | Usa o fuso de Brasília e verifica também os últimos minutos do dia anterior. |
| [Fila](../servidor/filas/processamento.ts) | Reserva a tarefa, consulta a fonte e registra quantas vagas foram lidas. |
| [Coleta](../servidor/coleta/fontes.ts) | Escolhe a integração conforme o endereço cadastrado. |
| [Classificação](../servidor/classificacao/) | Reconhece informações do texto e explica a decisão. |
| [Gravação](../servidor/banco-de-dados/vagas.ts) | Agrupa operações para reduzir as chamadas ao D1. |
| [Alertas](../servidor/notificacoes/alertas.ts) | Reserva, envia e confirma cada resumo. |
| [Testes](../servidor/testes/sistema.teste.ts) | Simula a API, as migrações e a fila com dados descartáveis. |

## Como ler os comentários da interface

Abra [o painel](../interface/aplicacao/paginas/painel.html) e procure o botão **Buscar agora**. Os parênteses em `(click)` indicam o evento que dispara uma ação. A função `buscar` vem da [sessão](../interface/aplicacao/servicos/sessao.ts). Ela usa a [comunicação](../interface/aplicacao/nucleo/comunicacao.ts) para enviar o pedido ao [servidor](../servidor/api/buscas.ts).

| O que aparece no HTML | Como interpretar |
| --- | --- |
| `{{ ... }}` | O Angular calcula a expressão e mostra o resultado como texto. |
| `[disabled]` | Se a expressão resultar em verdadeiro, o botão fica desativado. |
| `[(ngModel)]` | O valor do campo e o dado do formulário se atualizam nos dois sentidos. |
| `@if` e `@else` | A condição decide qual trecho aparece na tela. |
| `@for` e `track` | O Angular repete um trecho por item e usa a chave para reconhecer o mesmo item nas próximas atualizações. |
| `@let` | Dá um nome local ao resultado de uma expressão para reutilizá-lo no trecho atual. |

Um **sinal** guarda um valor que pode mudar. Quando o HTML lê o sinal de andamento da busca, o Angular passa a acompanhar esse dado. Ao receber o novo resumo, a sessão atualiza o sinal e o painel troca o texto do botão. O CSS define como o botão aparece em cada tamanho de tela.

## Configurações que precisam continuar legíveis pelas ferramentas

O JSON estrito não aceita comentários. As configurações do Angular, do TypeScript e do VS Code usam leitores que aceitam comentários, mesmo em arquivos com extensão `.json`. Para os demais arquivos, use as explicações abaixo.

| Arquivo | O que procurar | Como se conecta ao projeto |
| --- | --- | --- |
| [package.json](../package.json) | `scripts` | `start` inicia a interface local. `build` gera os arquivos do navegador. `dev:worker` atende a interface compilada e a API. `test` executa os testes do servidor. |
| [package.json](../package.json) | `dependencies` e `devDependencies` | O primeiro grupo inclui o Angular usado pela interface. O segundo inclui ferramentas como TypeScript e Wrangler. |
| [package-lock.json](../package-lock.json) | `packages` | O npm registra as versões resolvidas e as dependências de cada pacote. A instalação com `npm ci` usa esse registro para reproduzir o ambiente. |
| [.editorconfig](../.editorconfig) | Regras do editor | Editores compatíveis usam UTF-8 e dois espaços por nível de indentação. Em Markdown, preservam os espaços no fim da linha que podem indicar uma quebra. |
| [package.json](../package.json) | `prettier` | Ao formatar, o Prettier procura quebrar linhas perto de 100 caracteres, prefere aspas simples e usa o leitor do Angular para arquivos HTML. |
| [.gitignore](../.gitignore) | Regras de arquivos locais | Uma barra inicial indica a raiz do projeto. Uma regra com `!` volta a incluir uma exceção, como as preferências compartilhadas do editor. |

## Como o banco mudou em cada migração

Uma migração é um conjunto de instruções SQL que muda a estrutura ou os registros do banco. O D1 guarda o histórico do que já foi aplicado. Para entender uma coluna, localize a migração que a criou e siga o link da última coluna. Para evoluir o banco, acrescente uma nova migração.

| Migração | O que mudou | Onde isso aparece |
| --- | --- | --- |
| [0001](../migracoes/0001_inicial.sql) | Cria as tabelas de configuração, fontes, execuções, tarefas e vagas. Uma execução pode conter várias tarefas. | [Criação das buscas](../servidor/filas/execucoes.ts) |
| [0002](../migracoes/0002_buscas_email.sql) | Guarda as preferências de e-mail e registra as tentativas de entrega por execução. Antes de reutilizar o banco em outra instalação, confira os destinatários iniciais. | [Alertas](../servidor/notificacoes/alertas.ts) |
| [0003](../migracoes/0003_data_publicacao.sql) | Guarda a data de publicação informada pelo site, que pode ser anterior à primeira coleta. | [Cartão da vaga](../interface/aplicacao/componentes/cartao-vaga.html) |
| [0004](../migracoes/0004_vagas_afirmativas.sql) | Registra os marcadores do anúncio e as preferências de inclusão de vagas afirmativas. | [Classificação](../servidor/classificacao/classificador.ts) |
| [0005](../migracoes/0005_browser_run_rate_limit.sql) | Guarda quando a próxima tarefa pode usar o navegador remoto. | [Reserva do navegador](../servidor/filas/limite-navegador.ts) |
| [0006](../migracoes/0006_historico_vagas.sql) | A data de arquivamento separa os anúncios do histórico dos que continuam na lista ativa. | [Ações sobre vagas](../servidor/api/vagas.ts) |
| [0007](../migracoes/0007_nttdata_portal_atual.sql) | Atualiza o cadastro da NTT DATA para o endereço do portal de vagas. | [Leitura da NTT DATA](../servidor/integracoes/nttdata.ts) |
| [0008](../migracoes/0008_reserva_envio_email.sql) | Associa uma vaga à execução que reservou seu envio para reduzir duplicações. | [Reserva das notificações](../servidor/notificacoes/alertas.ts) |
| [0009](../migracoes/0009_credencial_email.sql) | Guarda a senha cifrada e o vetor de inicialização. A chave para decifrá-la fica no Worker. | [Credenciais](../servidor/seguranca/credenciais-de-envio.ts) |
| [0010](../migracoes/0010_inmetrics.sql) | Cadastra ou reativa a fonte da Inmetrics. | [Leitura da Inmetrics](../servidor/integracoes/empresa-gupy.ts) |
| [0011](../migracoes/0011_monitoramento.sql) | Registra visualização, ausências e encerramento de anúncios. Também ajuda a recuperar tarefas interrompidas. | [Gravação das vagas](../servidor/banco-de-dados/vagas.ts) |
| [0012](../migracoes/0012_perfil.sql) | Guarda o perfil escolhido e as informações de modalidade, turno e estados de cada vaga. | [Leitura do perfil](../servidor/classificacao/perfil.ts) |
| [0013](../migracoes/0013_empresas.sql) | Inclui ou reativa as 22 empresas monitoradas e mantém o histórico dos cadastros reaproveitados. | [Plataformas e limites](fontes-e-classificacao.md#empresas-da-migração-0013) |

## Como investigar uma falha

Comece em **Histórico de buscas** e leia o detalhe da fonte. Uma falha de conexão é diferente de uma listagem vazia. Em **Sites**, filtre por **Com falha** para revisar a URL. Algumas fontes podem bloquear a automação mesmo com o endereço correto.

Se a tela não refletir uma preferência recém-salva, confira se houve uma nova coleta daquela fonte. Os anúncios antigos só recebem os campos de modalidade, estados e turno ao serem consultados novamente.

## Acesso e privacidade

A versão atual foi feita para uma única pessoa. A chave abre o painel inteiro. O banco usa uma única configuração e uma única credencial de envio. Criar outra chave para o mesmo banco daria acesso aos mesmos registros.

### Para convidar uma pessoa agora

Use uma instalação independente, com endereço, Worker, banco D1, fila, chaves, remetente e destinatário próprios. Crie o banco a partir das migrações e mantenha os envios e o agendamento desativados até configurar os endereços. A migração histórica 0002 contém endereços pessoais como valores iniciais. Substitua esses valores na nova instalação antes de liberar acesso. Não copie dados reais, arquivos locais de acesso nem a chave de criptografia da instalação original.

### Para oferecer um endereço único no futuro

1. Identifique cada convidado com um provedor de identidade. Uma opção é o Cloudflare Access por convite. O servidor deve validar a assinatura, o emissor, o público e a validade do token recebido.
2. Vincule a identidade verificada a uma conta interna. O servidor determina qual conta pode ser consultada a cada pedido.
3. Separe fontes, preferências, histórico, candidaturas, leituras, dados de envio e segredos. Para poucas contas, um banco por pessoa facilita a separação. Se houver um banco compartilhado, cada consulta e restrição de unicidade precisa considerar a conta.
4. Aplique a mesma separação aos horários, mensagens da fila, reprocessamentos, limites de uso e reservas de e-mail.
5. Associe os dados antigos apenas à conta do proprietário e desative o acesso por chave compartilhada após a migração.
6. Antes de convidar alguém, teste duas contas em paralelo. Uma conta não deve conseguir consultar ou alterar um registro da outra mesmo conhecendo seu identificador. Confira também os destinatários de cada resumo e a revogação do acesso.

Consulte a [validação de tokens do Cloudflare Access](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/validating-json/) e as [orientações da OWASP para isolamento de contas](https://cheatsheetseries.owasp.org/cheatsheets/Multi_Tenant_Security_Cheat_Sheet.html).
