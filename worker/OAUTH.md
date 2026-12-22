# Login de visitantes — provedores adicionais

Google continua funcionando sem alterações. Microsoft e Apple ficam ocultos até todos os segredos correspondentes estarem configurados no Worker `arquivosdimas`. Nenhum segredo deve ser colocado no GitHub, no frontend ou nos logs.

## Microsoft
- Crie um registro de aplicativo Web em Microsoft Entra ID, habilitando contas pessoais Microsoft e contas corporativas/escolares.
- URI de redirecionamento: https://arquivosdimas.ribeiroarthurdimas.workers.dev/api/owner/site/oauth/microsoft/callback
- No Worker, cadastre `MICROSOFT_CLIENT_ID` e `MICROSOFT_CLIENT_SECRET` (valor do segredo).
- Fluxo authorization code + PKCE, state e nonce. A conta é identificada pelo tenant e subject, não pelo email. Email Microsoft não é utilizado para conceder preço especial cadastrado por email.

## Apple
- Requer configuração de Sign in with Apple para web, App ID principal habilitado, Services ID, chave privada e domínio.
- Domínio: arquivosdimas.ribeiroarthurdimas.workers.dev
- URL de retorno: https://arquivosdimas.ribeiroarthurdimas.workers.dev/api/owner/site/oauth/apple/callback
- No Worker, cadastre `APPLE_CLIENT_ID` (Services ID), `APPLE_TEAM_ID`, `APPLE_KEY_ID` e `APPLE_PRIVATE_KEY` (conteúdo PEM do .p8, como segredo).
- Fluxo authorization code form_post, state e nonce. O Worker gera o client secret ES256 de curta duração.

## Observações
- Os pedidos existentes continuam associados ao login Google original. Contas de provedores diferentes não são vinculadas automaticamente, mesmo que tenham o mesmo email.
- A administração continua restrita ao Google.
- Use `node worker/test-site.mjs` e `node worker/test-oauth.mjs` para testes locais com provedores simulados. Após cadastrar credenciais reais, valide o login no domínio de produção.
