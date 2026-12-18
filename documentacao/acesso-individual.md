# Acesso de outra pessoa

A versão atual foi feita para uma única pessoa. A chave abre o painel inteiro. O banco usa uma única configuração e uma única credencial de envio. Criar outra chave para o mesmo banco daria acesso aos mesmos registros.

## Para convidar uma pessoa agora

Use uma instalação independente, com endereço, Worker, banco D1, fila, chaves, remetente e destinatário próprios. Crie o banco a partir das migrações e mantenha os envios e o agendamento desativados até configurar os endereços. A migração histórica 0002 contém endereços pessoais como valores iniciais. Substitua esses valores na nova instalação antes de liberar acesso. Não copie dados reais, arquivos locais de acesso nem a chave de criptografia da instalação original.

## Para oferecer um endereço único no futuro

1. Identifique cada convidado com um provedor de identidade. Uma opção é o Cloudflare Access por convite. O servidor deve validar a assinatura, o emissor, o público e a validade do token recebido.
2. Vincule a identidade verificada a uma conta interna. O servidor determina qual conta pode ser consultada a cada pedido.
3. Separe fontes, preferências, histórico, candidaturas, leituras, dados de envio e segredos. Para poucas contas, um banco por pessoa facilita a separação. Se houver um banco compartilhado, cada consulta e restrição de unicidade precisa considerar a conta.
4. Aplique a mesma separação aos horários, mensagens da fila, reprocessamentos, limites de uso e reservas de e-mail.
5. Associe os dados antigos apenas à conta do proprietário e desative o acesso por chave compartilhada após a migração.
6. Antes de convidar alguém, teste duas contas em paralelo. Uma conta não deve conseguir consultar ou alterar um registro da outra mesmo conhecendo seu identificador. Confira também os destinatários de cada resumo e a revogação do acesso.

Consulte a [validação de tokens do Cloudflare Access](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/validating-json/) e as [orientações da OWASP para isolamento de contas](https://cheatsheetseries.owasp.org/cheatsheets/Multi_Tenant_Security_Cheat_Sheet.html).
