# Minha conta e identidades de clientes

- A conta tem um perfil independente do e-mail/provedor usado para entrar.
- Os pedidos permanecem associados ao subject original, inclusive após um vínculo. A autorização consulta as identidades da conta autenticada. Não há união por coincidência de e-mail.
- Vincular Google a uma conta por senha existente exige o token Google com um desafio único ligado à sessão, além da senha atual. O e-mail Google confirmado passa a ser o principal; a credencial manual permanece no endereço original. O cliente pode atualizar o principal com nova confirmação do Google vinculado.
- A administração continua exigindo a sessão administrativa Google original. Regras de valores, sandbox e pagamentos continuam usando as identidades e snapshots originais. Nenhuma senha, salt, hash ou token de sessão é retornado às telas.
- O usuário pode alterar a senha vinculada e encerrar outras sessões, e o administrador pode bloquear/desbloquear a conta do cliente.
- O cadastro manual coleta nome, confirmação de e-mail e senha, telefone/WhatsApp, Telegram e país (os três últimos opcionais). Não representa verificação de propriedade do e-mail.
- Para alterar o e-mail da credencial manual para um endereço arbitrário ou recuperar senha por e-mail, será necessário configurar um remetente transacional e comprovação por código ou link de uso único. O envio de mensagens não faz parte desta etapa. Microsoft e Telegram como provedores de autenticação também não estão habilitados; precisam de credenciais próprias e verificação de identidade antes de serem incluídos.

## Implantação

Em aprovação separada: fazer backup/export do D1, aplicar a migração aditiva `worker/migrations/0013_customer_accounts.sql` ao banco de produção e verificar as contagens/integração antes de implantar o Worker com esta branch. Não executar a migração em produção apenas para validar uma branch de preview com o binding de produção. Não apagar as tabelas anteriores. O Worker anterior continua operando com elas caso seja necessário voltar a versão de código.

Testes locais: `for f in worker/test-*.mjs; do node "$f" || exit 1; done`.
