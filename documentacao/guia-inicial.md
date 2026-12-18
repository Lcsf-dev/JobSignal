# Como o JobSignal funciona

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

## Como investigar uma falha

Comece em **Histórico de buscas** e leia o detalhe da fonte. Uma falha de conexão é diferente de uma listagem vazia. Em **Sites**, filtre por **Com falha** para revisar a URL. Algumas fontes podem bloquear a automação mesmo com o endereço correto.

Se a tela não refletir uma preferência recém-salva, confira se houve uma nova coleta daquela fonte. Os anúncios antigos só recebem os campos de modalidade, estados e turno ao serem consultados novamente.
