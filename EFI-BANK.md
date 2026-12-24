# Integração Efí Bank (Pix)

Guia de configuração e correção da integração com a API Pix do Efí Bank (antiga Gerencianet) no Worker `/api/owner/*`.

## O que foi corrigido

1. **Registro do webhook** (`worker/efi-pix.mjs`, `worker/owner.mjs`):
   - Enviado o cabeçalho `x-skip-mtls-checking: true` no `PUT /v2/webhook/{chave}`. O Cloudflare Workers não consegue exigir o certificado público da Efí em requisições *de entrada*; sem esse cabeçalho o cadastro falha com `A autenticação de TLS mútuo não está configurada na URL informada`. A segurança da notificação passa a depender do token secreto (`?token=...`) validado no Worker.
   - A URL cadastrada agora termina com `?token=<segredo>&ignorar=`. Sem `ignorar=`, a Efí acrescenta `/pix` ao caminho nas notificações reais e os callbacks chegavam em `/api/owner/webhooks/efi/pix`, que retornava 404.
   - O Worker aceita tanto `/api/owner/webhooks/efi` quanto `/api/owner/webhooks/efi/pix` (compatibilidade com webhooks registrados antes da correção), e a URL exibida/copiável no painel passou a ser exatamente a URL registrada, com token e `ignorar=`.
   - O Painel registra `webhook_registered` somente depois que a Efí aceita o cadastro; trocar credenciais ou ambiente reseta essa flag.
2. **Checkout do cliente** (`worker/owner.mjs`, `request-detail.html`, `my-requests.html`, `admin.html`):
   - `pricedOrder` passou a considerar a Efí e devolver `pixProvider` (`"efi"` ou `"mercadopago"`), `efiEnabled` e `access.showPayment` corretamente. Antes, um pedido só ficava disponível para pagamento se o Mercado Pago estivesse configurado.
   - `request-detail.html` escolhe `/efi/create` e `/efi/{txid}/status` quando `pixProvider === 'efi'`, restaura o QR de `payment.efiTxid` e não oferece "Cancelar PIX" para cobranças Efí (a API Pix não cancela `cob` já criada; ela expira sozinha).
   - Corrigido o cálculo do valor da cobrança: `orderPricing()` retorna `{mp, paypal}`, e o código passava o objeto inteiro para `cents(quote.amount)`, resultando em `NaN` (`Valor do pedido inválido`). Agora usa `prices.mp` e salva `quote` com o valor correto, permitindo que `syncEfi` valide o valor recebido no webhook.
   - Respostas de `/efi/{txid}/status` incluem `paid`/`test`, compatíveis com o polling da página; em homologação o status é `test_approved` (não libera download), e em produção `approved` libera os links.
   - Homologação (`sandbox`) só permite cobranças para e-mails administrativos (`ADMIN_EMAILS`), mesma regra do Mercado Pago.
3. **Certificado mTLS e pool de credenciais** (`worker/efi-pix.mjs`, `worker/owner.mjs`):
   - `EFI_CERT` ou proxy `EFI_PROXY_URL`/`EFI_PROXY_SECRET` são reconhecidos em `cert_bound`/`transport` (antes o painel mostrava "Pendente (EFI_CERT)" mesmo usando o proxy).
   - Suporte opcional a `EFI_CERT_SANDBOX` e `EFI_CERT_LIVE` (com fallback para `EFI_CERT`), já que a Efí emite certificados diferentes por ambiente.

## Pré-requisitos na conta Efí

1. No painel da Efí, crie uma **Aplicação** com API Pix habilitada para **Produção** e **Homologação**, contendo Client Id e Client Secret de cada ambiente.
2. Conceda somente os escopos necessários: `cob.write`, `cob.read`, `payloadlocation.read`, `webhook.write`, `webhook.read`. **Não** conceda `pix.send` nem `pix.write` (movimentação de dinheiro).
3. Em **API → Meus Certificados**, gere o certificado mTLS `.p12` de **Homologação** e de **Produção** (senha costuma ser vazia; o arquivo só pode ser baixado uma vez).
4. Tenha uma **Chave Pix** cadastrada na conta recebedora (CPF, e-mail, telefone ou EVP).

## Configuração no Cloudflare Worker

Secrets obrigatórios (`wrangler secret put <NOME>`):

| Secret | Uso |
| --- | --- |
| `ADMIN_EMAILS` | E-mails autorizados no painel (separados por vírgula) |
| `PAYMENT_CREDENTIALS_KEY` | Chave hex de 64 caracteres (`openssl rand -hex 32`) usada para cifrar Client Id/Secret, Chave Pix e token do webhook no D1 |

### Opção A — mTLS direto no Worker (binding `EFI_CERT`)

`wrangler.jsonc` já declara o binding `EFI_CERT`. Envie o certificado e associe o `certificate_id` retornado:

```sh
npx wrangler mtls-certificate upload --cert certificado.pem --key chave.pem
npx wrangler deploy
```

Se usar certificados separados para cada ambiente, adicione os bindings `EFI_CERT_SANDBOX` e `EFI_CERT_LIVE` em `wrangler.jsonc` com os respectivos `certificate_id`. Na dúvida, use a Opção B.

### Opção B — proxy mTLS (`efi-proxy/server.mjs`)

O Worker chama um servidor próprio (VPS/servidor com saída fixa) que carrega o `.p12` e faz a chamada mTLS à Efí. Esse servidor **não** recebe webhooks; apenas faz chamadas de saída.

```sh
EFI_PROXY_SECRET=<mesmo segredo do Worker> \
EFI_CERT_SANDBOX_P12_BASE64=<base64 do .p12 de homologação> \
EFI_CERT_LIVE_P12_BASE64=<base64 do .p12 de produção> \
node efi-proxy/server.mjs
```

Configure no Worker:

```sh
npx wrangler secret put EFI_PROXY_URL      # https://seu-proxy.exemplo.com
npx wrangler secret put EFI_PROXY_SECRET   # igual ao EFI_PROXY_SECRET do proxy
```

O `wrangler.jsonc` mantém `run_worker_first: ["/api/owner/*"]` para que o Worker — e não os assets estáticos — receba os callbacks.

## Ativação pelo painel

1. Abra `/admin.html` → seção **Efí Bank (Pix mTLS)**.
2. Preencha **Client ID**, **Client Secret** e **Chave Pix** do ambiente desejado e clique em **Salvar Efí**.
3. Selecione **Homologação (sandbox)** primeiro, clique em **Testar conexão** e depois em **Registrar webhook**. O painel exibirá a URL completa (`.../api/owner/webhooks/efi?token=<64 hex>&ignorar=`), que é salva na Efí.
4. Confira **Testar conexão** → `Conexão OK`, o indicador verde e a nota *"Webhook registrado na Efí com token secreto (ignorar=/pix)"*.
5. Marque **Ativo no checkout** e clique em **Salvar Efí**.
6. Faça um pedido de teste: em homologação, cobranças de **R$ 0,01 a R$ 10,00** são confirmadas automaticamente pela Efí e disparam o webhook. Esses pagamentos ficam como `test_approved` e **não liberam downloads**; para liberar de verdade use **Produção (live)**.

> Ordem importante: o segredo do token é gravado no D1 **antes** da chamada `PUT /v2/webhook` porque a Efí envia uma notificação de teste durante o cadastro. Se o registro falhar, clique novamente em **Registrar webhook** (o mesmo token é reutilizado).

## Verificação

```sh
node worker/test-efi.mjs
```

O teste simula a API da Efí (OAuth, `PUT /v2/cob`, `GET /v2/loc/{id}/qrcode`, `PUT /v2/webhook`, `GET /v2/cob`), valida o cabeçalho `x-skip-mtls-checking`, a URL com `?token=...&ignorar=`, a rejeição de webhook sem token, as rotas `/webhooks/efi` e `/webhooks/efi/pix`, a aprovação em homologação e produção e o transporte via proxy.

## Solução de problemas

| Sintoma | Causa / correção |
| --- | --- |
| `A autenticação de TLS mútuo não está configurada na URL informada` | Falta `x-skip-mtls-checking: true` ou o domínio do webhook não responde HTTPS 200. Reexecute **Registrar webhook** após o deploy desta versão. A Efí removeu esse recurso da documentação em português, mas mantém na [documentação em inglês](https://dev.efipay.com.br/en/docs/api-pix/webhooks/); se a conta não aceitar o cabeçalho, solicite ao suporte da Efí a liberação de skip-mTLS ou hospede o endpoint do webhook num servidor que valide a cadeia pública da Efí e encaminhe ao Worker. |
| Pagamento aprovado na Efí, mas pedido continua pendente | Webhook registrado sem `?ignorar=` (notificação chega em `/pix`), token diferente ou `PAYMENT_CREDENTIALS_KEY` ausente no Worker. Reexecute **Registrar webhook** e confira a URL copiada no painel. |
| `Não foi possível acessar as credenciais protegidas` | `PAYMENT_CREDENTIALS_KEY` não configurado ou alterado depois de salvar as credenciais; nesse caso é preciso salvar as credenciais novamente. |
| `Efí Bank: A autenticação de TLS mútuo não está configurada` ou `403` ao criar cobrança | Certificado `.p12` errado para o ambiente selecionado ou escopos da aplicação incompletos. Use `EFI_CERT_SANDBOX`/`EFI_CERT_LIVE` ou os dois `.p12` no proxy e confira os escopos. |
| `Pagamento em homologação estão disponíveis apenas para administradores` | `mode = sandbox`; entre com um e-mail listado em `ADMIN_EMAILS` ou mude para `live`. |
| `Valor do pedido inválido` | Defina o valor base em **Admin → Valores** (a taxa global é embutida no preço final). |
| Indicador de certificado "Pendente" | Configure `EFI_CERT` ou `EFI_PROXY_URL` + `EFI_PROXY_SECRET` e faça novo deploy. |
