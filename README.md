# JobSignal

Aplicação pessoal para acompanhar vagas de tecnologia em estágio, trainee, júnior, analista júnior, pleno, sênior e liderança técnica. O JobSignal consulta fontes de emprego cadastradas, classifica anúncios com critérios conservadores e reúne os resultados em um painel. A candidatura é feita no anúncio original.

[Mapa do código](#mapa-do-código) · [Guia para iniciantes](documentacao/guia-inicial.md) · [Desenvolvimento local](#desenvolvimento-local)

## 🖥️ Prévia da interface

![Painel inicial do JobSignal](publico/imagens/documentacao/painel-atual.png)

*Painel com dados fictícios para demonstração.*

[Acesso e privacidade](documentacao/guia-inicial.md#acesso-e-privacidade) · [Fontes e classificação](documentacao/fontes-e-classificacao.md) · [Inmetrics](documentacao/fontes-e-classificacao.md#inmetrics)

## ✨ Funcionalidades

- 🔎 **Coleta:** buscas manuais e automáticas em fontes compatíveis, com histórico de execução e falhas por fonte.
- 🎯 **Classificação:** uma vaga só é elegível quando o anúncio traz evidências de atuação em TI, nível e modalidade selecionados e disponibilidade para residentes no Brasil. Casos sem confirmação ficam pendentes de verificação.
- 🗂️ **Acompanhamento:** em vagas elegíveis, use os botões do cartão. **Tenho interesse** mantém o anúncio no painel. **Me candidatei** e **Descartar** vão para o **Histórico de vagas**, com opção de restauração.
- ✉️ **Notificações:** ao concluir uma busca, o sistema pode enviar um único resumo com os links de todas as vagas elegíveis ainda não notificadas. Vagas já enviadas não entram novamente no resumo.
- 🔐 **Acesso:** API protegida por chave pessoal, sem cadastro público de usuários.

## 🧱 Arquitetura

| Camada | Tecnologia | Responsabilidade |
| --- | --- | --- |
| Interface | Angular | Painel, filtros, histórico e ajustes |
| Aplicação | Cloudflare Workers | API, coleta, classificação e envio de notificações |
| Persistência | Cloudflare D1 | Configurações, fontes, vagas, execuções e histórico |
| Processamento | Cloudflare Queues e Durable Objects Alarms | Buscas em segundo plano e agendamento |
| Arquivos estáticos | Cloudflare Workers Assets | Interface compilada |

## Mapa do código

Comece pela [entrada do Angular](interface/principal.ts) e pela [estrutura das telas](interface/aplicacao/aplicacao.html). Em [páginas](interface/aplicacao/paginas/), cada par de arquivos tem o mesmo nome. O HTML mostra os dados e os botões. O TypeScript define o que acontece quando você interage com eles.

A [sessão](interface/aplicacao/servicos/sessao.ts) guarda o estado compartilhado. A [listagem](interface/aplicacao/servicos/listagem.ts) cuida dos filtros e da paginação. Ambas usam a [comunicação com a API](interface/aplicacao/nucleo/comunicacao.ts). No servidor, a [entrada](servidor/entrada.ts) encaminha os pedidos para as [rotas](servidor/api/rotas.ts), que verificam o acesso antes de escolher a função responsável.

| Quero entender como o sistema… | Começo na interface | Pedido à API | Sigo no servidor |
| --- | --- | --- | --- |
| Atualiza os indicadores | [Painel](interface/aplicacao/paginas/painel.ts) | `GET /api/estado` | [Painel](servidor/api/painel.ts) |
| Filtra os anúncios já coletados | [Vagas](interface/aplicacao/paginas/vagas.ts) | `GET /api/vagas` | [Listas](servidor/api/listas.ts) |
| Registra interesse ou candidatura | [Cartão da vaga](interface/aplicacao/componentes/cartao-vaga.ts) | `PATCH /api/vagas/:id` | [Vagas](servidor/api/vagas.ts) |
| Reconhece e cadastra um site | [Sites](interface/aplicacao/paginas/fontes.ts) | `POST /api/identificar` e `POST /api/fontes` | [Fontes](servidor/api/fontes.ts) |
| Salva o perfil das próximas buscas | [Configurações](interface/aplicacao/paginas/preferencias.ts) | `PUT /api/configuracao` | [Preferências](servidor/api/preferencias.ts) |
| Mostra o resultado de cada site | [Histórico de buscas](interface/aplicacao/paginas/historico.ts) | `GET /api/execucoes/:id/tarefas` | [Buscas](servidor/api/buscas.ts) |

### O que acontece ao clicar em Buscar agora

1. O [botão do painel](interface/aplicacao/paginas/painel.html) chama a sessão, que envia `POST /api/executar`. O [servidor](servidor/api/buscas.ts) verifica se já há uma busca em andamento.
2. Uma [execução](servidor/filas/execucoes.ts) representa a busca inteira. Cada site selecionado recebe uma tarefa na fila. Por isso, a busca continua mesmo se você fechar o painel.
3. O [processamento da tarefa](servidor/filas/processamento.ts) chama a [coleta](servidor/coleta/fontes.ts). Cada [integração](servidor/integracoes/) converte o formato do site em um formato comum de vaga.
4. Antes de salvar cada anúncio, a [rotina de gravação](servidor/banco-de-dados/vagas.ts) consulta o [classificador](servidor/classificacao/classificador.ts). Para entender por que uma vaga foi aceita ou descartada, consulte [Fontes e classificação](documentacao/fontes-e-classificacao.md).
5. Ao concluir a execução, o servidor verifica se deve [enviar um resumo](servidor/notificacoes/alertas.ts). A sessão consulta o estado da busca e atualiza a tela.

O [teste do sistema](servidor/testes/sistema.teste.ts) permite acompanhar esse fluxo com dados de teste. A estrutura do banco evolui por meio das [migrações](migracoes/). Preserve os nomes das migrações aplicadas para manter o histórico do banco.

### Arquivos de trabalho e arquivos gerados

Edite as telas em [interface](interface/), os recursos estáticos em [publico](publico/) e as configurações de compilação em [configuracoes](configuracoes/). A compilação recria `compilado/`. O npm gerencia `node_modules/`. O Wrangler guarda o banco local em `.wrangler/state/`, e a chave de desenvolvimento fica em `.dev.vars`. Preserve esses dados locais durante a limpeza.

As imagens ficam em [publico/imagens](publico/imagens/). A pasta [identidade-visual](publico/imagens/identidade-visual/) reúne o original, o logotipo otimizado e o ícone. A pasta [documentacao](publico/imagens/documentacao/) guarda as capturas do README. O Angular copia apenas os caminhos listados em `assets` no [angular.json](angular.json). Ao incluir uma imagem para as telas, acrescente o caminho nessa lista e use a URL sem o prefixo `publico/`.

### Organização e limpeza local

O [Explorador do VS Code](.vscode/settings.json) oculta as pastas das ferramentas, as dependências, a compilação e o arquivo de acesso local. Para voltar a ver algum item, abra as configurações da área de trabalho, procure por `files.exclude` e desmarque a regra correspondente. Se adicionar rotinas do GitHub Actions, desmarque também `.github` para visualizar os fluxos.

O cache em disco do Angular está desativado. A compilação normal mantém a saída para testes com o Worker. Depois de uma publicação bem-sucedida pelo comando `npm run publicar`, o npm executa a [limpeza dos temporários](configuracoes/limpar-temporarios.mjs). Ela remove apenas arquivos reconhecidos em `compilado/` e diretórios vazios previstos pelo script, incluindo `.wrangler/tmp/`.

Ao terminar os testes locais, encerre o Worker antes de usar `npm run limpar`. Para voltar a testar, execute `npm run build` antes de `npm run dev:worker`. O banco em `.wrangler/state/` e as credenciais ficam fora da limpeza.

## Desenvolvimento local

**Pré-requisitos:** Node.js e npm compatíveis com as versões declaradas em `package.json`. Para usar recursos remotos, autentique o Wrangler na conta Cloudflare que contém o projeto.

1. Instale as dependências:

   ```powershell
   npm ci
   ```

2. Copie `configuracoes/exemplo-de-ambiente.txt` para `.dev.vars` e configure `ACESSO_TOKEN` com uma chave aleatória de pelo menos 24 caracteres. `.dev.vars` é local e não deve ser versionado.

3. Aplique as migrações locais, compile a interface e inicie o Worker:

   ```powershell
   npm run db:local
   npm run build
   npm run dev:worker
   ```

Abra o endereço informado pelo Wrangler e insira a chave configurada. O Worker local serve a interface compilada em `compilado/navegador/` e a API na mesma origem. Depois de alterar a interface, execute `npm run build` novamente; `npm run start` inicia apenas o servidor de desenvolvimento do Angular.

## Perfil e pesquisa

Em **Configurações**, marque os níveis e as modalidades desejadas. A seleção original continua valendo até a primeira alteração. Vagas remotas abrangem todo o Brasil. Híbridas e presenciais respeitam os estados marcados. A lista vazia de UFs aceita todos os estados. Com **Somente vagas noturnas**, um turno sem confirmação gera pendência quando os demais critérios são atendidos.

A pesquisa em **Vagas** refina os resultados disponíveis. Ela não muda os avisos. As regras salvas são aplicadas quando o anúncio volta a ser consultado.

## 🔗 Fontes e critérios

Cadastre a página de listagem de uma fonte compatível. Para saber quais endereços usar e como as vagas são selecionadas, consulte o [mapa das empresas e integrações](documentacao/fontes-e-classificacao.md#empresas-da-migração-0013). O monitoramento lê os níveis, as modalidades, os estados e o turno salvos em **Preferências**. Os filtros temporários das listas só afetam a visualização.

Uma URL sem integração reconhecida fica pendente. Se a coleta falhar, confira o **Histórico de buscas**. O [guia de fontes](documentacao/fontes-e-classificacao.md) detalha como cada portal é consultado, quando uma lista vazia é válida e quais limites se aplicam às buscas.

## ✉️ Notificações por e-mail

Em **Configurações**, configure remetente, destinatário e a opção de receber notificações. Para envio pelo Gmail, a conta remetente precisa ter verificação em duas etapas e uma senha de app. Salve essa senha no campo próprio da interface; não use a senha normal da conta. A senha de app é criptografada no D1 com uma chave mantida como segredo do Worker.

O segredo `EMAIL_ENCRYPTION_KEY` deve conter **32 bytes codificados em Base64**. Em uma instalação nova, configure esse segredo antes de salvar a senha de app. Não altere uma chave já usada sem migrar a credencial criptografada.

Ao término de cada busca, o JobSignal reúne as vagas elegíveis que ainda não foram notificadas em **uma mensagem com seus links**. Buscas manuais seguem a mesma regra. Vagas arquivadas ou já enviadas ficam fora do próximo resumo. Se a confirmação de entrega for incerta, a tentativa fica registrada para conferência antes de qualquer reenvio.

O envio por OAuth 2.0 também é suportado quando os segredos `GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET` e `GMAIL_REFRESH_TOKEN` estão configurados. O botão **Enviar e-mail de teste** em Configurações serve para verificar as credenciais e a entrega.

## Atualização de instalações existentes

O Wrangler lê `migracoes/`. Os nomes de 0001 a 0010 foram preservados para manter o histórico do D1. Confira se as pendências correspondem à instalação. A migração 0011 acrescenta leitura, ausência de vagas e recuperação da fila. A 0012 salva o perfil de trabalho e as características das vagas. A [migração 0013](migracoes/0013_empresas.sql) inclui ou reaproveita 22 fontes sem redefinir horários, preferências ou candidaturas. Programe a atualização do Worker junto com a migração, fora do horário das buscas. As colunas dos anúncios existentes são preenchidas nas próximas coletas.

A migração 0016 mantém os dois horários selecionados e respeita a pausa existente. Em **Agenda diária**, desmarque qualquer horário para desativá-lo sem apagar a hora. A pausa geral conserva ambas as seleções. A busca manual continua disponível.

## ☁️ Publicação

O `wrangler.jsonc` define Worker, banco D1, fila, recursos de limitação de taxa, arquivos estáticos e o Durable Object da agenda. Em uma conta nova, provisionar o banco e a fila exige atualizar o identificador do D1 nesse arquivo. Na conta já configurada, aplique apenas as novas migrações antes de publicar.

```powershell
npm run db:remoto
npm run publicar
```

`npm run publicar` compila o Angular e publica o Worker com seus arquivos estáticos. Cadastre `ACESSO_TOKEN` e `EMAIL_ENCRYPTION_KEY` como segredos do Worker com `npx wrangler secret put NOME_DO_SEGREDO`; nunca inclua valores reais no repositório. `GECKO_API_KEY` não é usada nas buscas, mesmo se já estiver configurada no ambiente publicado.

Após a primeira publicação com a agenda por alarmes, abra o painel autenticado antes do próximo horário. O primeiro acesso a `/api/estado` programa o alarme. Confirme a previsão no painel. Depois disso a agenda permanece ativa com o navegador fechado e só programa revisões enquanto houver trabalho pendente. O vencimento das vagas é conferido nas buscas, nas revisões e ao consultar o painel ou as vagas.

## ✅ Verificação

```powershell
npm test
npm run verificar:worker
npm run build
```

Os comandos executam os testes das regras e dos adaptadores, verificam os tipos do Worker e compilam a interface. Antes de considerar uma integração recuperada após uma mudança no portal de origem, confira uma busca real e os links gerados.

## 🔒 Segurança e limites

A API exige a chave de acesso em suas rotas e usa limites de requisições configurados no Worker. A chave informada na interface fica em `sessionStorage`; segredos de envio permanecem fora do código e da interface compilada. A instalação atual é individual. Antes de convidar alguém, consulte [como separar os dados e as credenciais](documentacao/guia-inicial.md#acesso-e-privacidade).

A classificação depende das informações publicadas pelas fontes e pode deixar anúncios inconclusivos na lista de pendências. O JobSignal não realiza candidaturas nem garante a disponibilidade contínua de portais de terceiros.
