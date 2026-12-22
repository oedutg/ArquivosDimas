# Administração independente (primeira etapa)

Esta branch adiciona um painel novo em /admin-local.html e uma API /api/owner/*, sem mexer na administração original nem enviar credenciais para o backend do autor. O catálogo próprio começa vazio. Pedidos, pagamentos, banners, importação do acervo externo e integração do catálogo com a homepage antiga não fazem parte desta etapa.

## Pré-requisitos para publicação
1. Crie um cliente OAuth 2.0 do tipo aplicativo Web no Google Auth Platform. Em Origens JavaScript autorizadas, registre https://limaalef-github-io.ribeiroarthurdimas.workers.dev (sem caminho).
2. Crie um banco Cloudflare D1 em sua própria conta, aplique worker/schema.sql e configure um binding D1 chamado DB.
3. Configure no Worker as variáveis GOOGLE_CLIENT_ID (o ID público do cliente Web) e ADMIN_EMAILS (os e-mails autorizados separados por vírgula). Não coloque os e-mails nem credenciais no GitHub. O login usa a assinatura do ID token, não exige client secret.
4. Configure a implantação para executar worker/owner.mjs como módulo Worker e servir o site estático pelo binding ASSETS; reserve /api/owner/* para as rotas dinâmicas. Exclua worker/, arquivos de configuração e documentação do diretório publicado.
5. Após definir o identificador D1 e a configuração do deploy, teste o painel no endereço /admin-local.html. Não mescle a branch antes de configurar a implantação.

## Verificação
Execute node worker/test-owner.mjs para verificar rotas sem login, origens indevidas, credenciais inválidas e comportamento sem bindings. O teste não usa Google/D1 reais. O login real, criação, edição e exclusão devem ser confirmados após a configuração.

Google Identity Services: https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid
Cloudflare D1: https://developers.cloudflare.com/d1/get-started/
