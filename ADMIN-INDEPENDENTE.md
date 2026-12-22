# Administração independente (primeira etapa)

Esta branch adiciona um painel novo em /admin-local.html e uma API /api/owner/*, sem mexer na administração original nem enviar credenciais para o backend do autor. O catálogo próprio começa vazio. Pedidos, pagamentos, banners, importação do acervo externo e integração do catálogo com a homepage antiga não fazem parte desta etapa.

## Pré-requisitos para publicação
1. Crie um cliente OAuth 2.0 do tipo aplicativo Web no Google Auth Platform. Em Origens JavaScript autorizadas, registre https://limaalef-github-io.ribeiroarthurdimas.workers.dev (sem caminho).
2. O banco D1 sports-archive-db está vinculado como DB no wrangler.jsonc. Aplique worker/schema.sql no banco antes de publicar.
3. GOOGLE_CLIENT_ID está configurado no wrangler.jsonc. Após publicar a primeira versão contendo o módulo Worker, adicione ADMIN_EMAILS como Secret no Worker (e-mails autorizados separados por vírgula). Não coloque os e-mails nem credenciais no GitHub. O login usa assinatura do ID token e não exige client secret. Sem ADMIN_EMAILS, a API permanece indisponível com HTTP 503.
4. A configuração Wrangler mantém o nome existente limaalef-github-io, define worker/owner.mjs como entrada, ASSETS para os arquivos estáticos e /api/owner/* como rotas dinâmicas. Use o comando de implantação existente npx wrangler deploy. A .assetsignore exclui os arquivos do backend e de configuração.
5. Após aprovar a mesclagem na main, aguarde o build e configure ADMIN_EMAILS. Depois teste /admin-local.html. As páginas originais não foram alteradas.

## Verificação
Execute node worker/test-owner.mjs para verificar rotas sem login, origens indevidas, credenciais inválidas e comportamento sem bindings. O teste não usa Google/D1 reais. O login real, criação, edição e exclusão devem ser confirmados após a configuração.

Google Identity Services: https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid
Cloudflare D1: https://developers.cloudflare.com/d1/get-started/
