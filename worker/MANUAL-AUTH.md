# Login público por e-mail e senha

Google permanece como login público e administrativo. Microsoft e Apple foram removidos. Contas manuais são identificadas por `manual:<UUID>`; não herdam pedidos nem privilégios de contas Google mesmo quando o endereço informado coincide.

## Configuração
- Migração `0008_manual_auth.sql`.
- Cloudflare Turnstile Managed, actions `login` e `signup`, hostname de produção `arquivosdimas.ribeiroarthurdimas.workers.dev`.
- Guardar `TURNSTILE_SECRET` e `PASSWORD_PEPPER` no Worker. O pepper é hex aleatório de 32 bytes e não deve ser rotacionado sem migração de hashes.
- PBKDF2-SHA256 100.000 iterações (limite WebCrypto Workers), com salt aleatório e HMAC pepper; senha mínima 15 caracteres. Limite de tentativas por IP e e-mail e rejeição de reuso do CAPTCHA.
- A entrega de e-mail, confirmação da titularidade e recuperação de senha ainda não estão implementadas. Contas manuais não recebem descontos vinculados a e-mail não confirmado. Preços por item e valor padrão permanecem disponíveis.
- Testes: `node worker/test-site.mjs` e `node worker/test-manual-auth.mjs`.
