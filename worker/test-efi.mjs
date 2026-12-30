import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import worker from './owner.mjs';
import {efiCertBound, efiTransport, efiTxidValid} from './efi-pix.mjs';

const sql = new DatabaseSync(':memory:');
sql.exec('CREATE TABLE owner_sessions(token_hash TEXT PRIMARY KEY,email TEXT,expires_at INTEGER);CREATE TABLE owner_login_challenges(nonce_hash TEXT PRIMARY KEY,expires_at INTEGER);CREATE TABLE owner_orders(id TEXT PRIMARY KEY,data TEXT);');
sql.exec(readFileSync(new URL('./migrations/0003_site_orders.sql', import.meta.url), 'utf8'));
sql.exec(readFileSync(new URL('./migrations/0004_admin_settings.sql', import.meta.url), 'utf8'));
sql.exec(readFileSync(new URL('./migrations/0005_download_log.sql', import.meta.url), 'utf8'));
sql.exec(readFileSync(new URL('./migrations/0006_payment_indexes.sql', import.meta.url), 'utf8'));
sql.exec(readFileSync(new URL('./migrations/0008_manual_auth.sql',import.meta.url),'utf8'));
sql.exec(readFileSync(new URL('./migrations/0013_customer_accounts.sql',import.meta.url),'utf8'));
const DB = {
 prepare(q) {
  let args = [];
  return {
   bind(...v) { args = v; return this; },
   async first() { return sql.prepare(q).get(...args) || null; },
   async all() { return {results: sql.prepare(q).all(...args)}; },
   async run() { return {meta: {changes: Number(sql.prepare(q).run(...args).changes)}}; }
  };
 },
 async batch(stmts) {
  sql.exec('BEGIN');
  try { const out = []; for (const s of stmts) out.push(await s.run()); sql.exec('COMMIT'); return out; }
  catch (e) { sql.exec('ROLLBACK'); throw e; }
 }
};

let paid = false;
const notifications=[];
const calls = [];
const cert = {fetch: (url, opts) => globalThis.fetch(url, opts)};
const env = {
 DB, GOOGLE_CLIENT_ID: 'test-client', ADMIN_EMAILS: 'admin@example.com',
 PAYMENT_CREDENTIALS_KEY: '1'.repeat(64), EFI_CERT: cert, TG_NOTIFY_URL:'https://notify.example.com', TG_NOTIFY_SECRET:'test-notify'
};
const origin = 'https://test.workers.dev';
globalThis.fetch = async (url, opts = {}) => {
 const u = String(url), path = u.replace(/^https:\/\/pix(?:-h)?\.api\.efipay\.com\.br/, '');
 calls.push({url: u, opts});
 if(u==='https://notify.example.com/notify/order'){notifications.push(JSON.parse(opts.body));return Response.json({ok:true});}
 if (u === 'https://www.googleapis.com/oauth2/v3/certs') return Response.json({keys: [jwk]});
 if (path === '/oauth/token') {
  assert.equal(opts.headers.Authorization, 'Basic ' + btoa('Client_Id_test:Client_Secret_test'));
  return Response.json({access_token: 'efi-token'});
 }
 if (path.startsWith('/v2/webhook/')) {
  assert.equal(opts.method, 'PUT');
  assert.equal(opts.headers['x-skip-mtls-checking'], 'true');
  assert.equal(opts.headers.Authorization, 'Bearer efi-token');
  return Response.json({webhookUrl: JSON.parse(opts.body).webhookUrl});
 }
 if (path.startsWith('/v2/cob/') && opts.method === 'PUT') {
  const b = JSON.parse(opts.body);
  assert.equal(opts.headers.Authorization, 'Bearer efi-token');
  assert.equal(b.chave, 'pix@example.com');
  assert.equal(b.devedor.cpf, '52998224725');
  assert.equal(b.valor.original, '8.42');
  return Response.json({txid: path.split('/').pop(), status: 'ATIVA', loc: {id: 123}, pixCopiaECola: '000201EFI'});
 }
 if (path === '/v2/loc/123/qrcode') return Response.json({qrcode: '000201EFI', imagemQrcode: 'data:image/png;base64,aGVsbG8='});
 if (path.startsWith('/v2/cob/') && opts.method === 'GET') {
  return Response.json({
   txid: path.split('/').pop(), status: paid ? 'CONCLUIDA' : 'ATIVA', valor: {original: '8.42'},
   pix: paid ? [{endToEndId: 'E123', txid: path.split('/').pop(), valor: '8.42', horario: '2026-12-24T12:00:00Z'}] : []
  });
 }
 throw new Error('Unexpected fetch: ' + u);
};

const key = await crypto.subtle.generateKey({name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1,0,1]), hash: 'SHA-256'}, true, ['sign', 'verify']);
const jwk = await crypto.subtle.exportKey('jwk', key.publicKey);
jwk.kid = 'test'; jwk.alg = 'RS256';
const b64 = x => Buffer.from(x).toString('base64url');
async function jwt(nonce, email, sub) {
 const t = Math.floor(Date.now() / 1000);
 const s = b64(JSON.stringify({alg: 'RS256', kid: 'test'})) + '.' + b64(JSON.stringify({iss: 'https://accounts.google.com', aud: 'test-client', iat: t, exp: t + 300, nonce, email, sub, email_verified: true, name: 'Test'}));
 return s + '.' + b64(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key.privateKey, new TextEncoder().encode(s)));
}
const req = (path, method = 'GET', data, cookie = '') => worker.fetch(new Request(origin + '/api/owner' + path, {
 method, headers: {Origin: origin, Cookie: cookie, 'Content-Type': 'application/json'},
 ...(data === undefined ? {} : {body: JSON.stringify(data)})
}), env);
const cookieOf = (r, name) => r.headers.getSetCookie().map(x => x.split(';')[0]).find(s => s.startsWith(name + '='));
async function login(path, email, sub) {
 const cfg = await req(path + '/config');
 const {nonce} = await cfg.json();
 const c = cookieOf(cfg, path === '/site' ? 'site_nonce' : 'owner_nonce');
 const r = await req(path + '/login', 'POST', {nonce, credential: await jwt(nonce, email, sub)}, c);
 assert.equal(r.status, 200, await r.clone().text());
 return cookieOf(r, path === '/site' ? 'site_session' : 'owner_session');
}
const admin = await login('', 'admin@example.com', 'admin');
const site = await login('/site', 'admin@example.com', 'admin');
function seedOrder(id, status='ready', withLink=true) {
 const order = {
  id, user: {email: 'admin@example.com', name: 'Test', provider: 'google'},
  contact: {channel: 'email', value: 'admin@example.com'}, lang: 'pt-BR',
  items: [{id: 'abc123', sport: 'football', label: 'Jogo', link: withLink ? {url: 'https://example.com/file'} : null}],
  notes: '', status, createdAt: '2026-12-24T12:00:00Z', updatedAt: '2026-12-24T12:00:00Z',
  paymentAccessGranted: false, paymentExternal: false
 };
 sql.prepare('INSERT INTO owner_orders(id,data) VALUES(?,?)').run(id, JSON.stringify(order));
 sql.prepare('INSERT INTO owner_order_identity(order_id,google_sub,created_at) VALUES(?,?,?)').run(id, 'admin', '2026-12-24T12:00:00Z');
 return order;
}
seedOrder('ORD-11111111-1111-4111-8111-111111111111');

// Sem EFI_CERT nem proxy, o checkout Pix não é oferecido
assert.equal(efiCertBound({}), false);
assert.equal(efiTransport({}), 'none');
assert.equal(efiTransport({EFI_CERT: cert}), 'mtls');
assert.equal(efiTransport({EFI_PROXY_URL: 'https://proxy.example.com', EFI_PROXY_SECRET: 's'}), 'proxy');

let r = await req('/orders/ORD-11111111-1111-4111-8111-111111111111', 'GET', undefined, site);
assert.equal((await r.json()).pixProvider, null);

// Configura e ativa Efí
r = await req('/admin/efi-settings', 'PUT', {
 enabled: true, mode: 'sandbox', client_id: 'Client_Id_test', client_secret: 'Client_Secret_test', pix_key: 'pix@example.com'
}, admin);
assert.equal(r.status, 200, await r.clone().text());
let info = await r.json();
assert.equal(info.cert_bound, true);
assert.equal(info.transport, 'mtls');

// Testa conexão OAuth + mTLS
r = await req('/admin/efi-settings/test', 'POST', {}, admin);
assert.equal(r.status, 200, await r.clone().text());
assert.equal((await r.json()).ok, true);

// Registra webhook: precisa enviar x-skip-mtls-checking e ?token=...&ignorar=
r = await req('/admin/efi-settings/webhook', 'POST', {}, admin);
assert.equal(r.status, 200, await r.clone().text());
info = await r.json();
assert.equal(info.webhook_registered, true);
const whCall = calls.find(c => c.url.includes('/v2/webhook/'));
const registeredUrl=JSON.parse(whCall.opts.body).webhookUrl;
const secret = new URL(registeredUrl).searchParams.get('token');
assert.notEqual(new URL(info.webhook_url).searchParams.get('token'), secret, 'the API masks the secret');
assert.ok(secret && secret.length === 64);
assert.equal(new URL(info.webhook_url).searchParams.has('ignorar'), true);
assert.equal(whCall.opts.headers['x-skip-mtls-checking'], 'true');
assert.equal(whCall.opts.body, JSON.stringify({webhookUrl: registeredUrl}));

const settingsGet = await (await req('/admin/efi-settings', 'GET', undefined, admin)).json();
assert.equal(settingsGet.webhook_url, info.webhook_url);

// Valor base (taxa embutida de 5% => R$ 8,42) sem credenciais do Mercado Pago
r = await req('/admin/payment-settings', 'PUT', {base_amount: 8, fee_percent: 5}, admin);
assert.equal(r.status, 200, await r.clone().text());

// Pedido passa a usar Efí como provedor Pix
r = await req('/orders/ORD-11111111-1111-4111-8111-111111111111', 'GET', undefined, site);
let order = await r.json();
assert.equal(order.pixProvider, 'efi');
assert.equal(order.efiEnabled, true);
assert.equal(order.access.showPayment, true);

// Cria cobrança Pix
r = await req('/efi/create', 'POST', {orderId: order.id, cpf: '52998224725'}, site);
assert.equal(r.status, 200, await r.clone().text());
const charge = await r.json();
assert.equal(charge.provider, 'efi');
assert.equal(charge.pixQrBase64, 'aGVsbG8=');
assert.equal(charge.pixCopyPaste, '000201EFI');
assert.ok(efiTxidValid(charge.txid));

// Consulta status antes do pagamento
r = await req('/efi/' + charge.txid + '/status', 'GET', undefined, site);
assert.deepEqual(await r.json(), {
 provider: 'efi', txid: charge.txid, status: 'pending', paid: false, test: false,
 paidAt: null, expiresAt: charge.expiresAt, amount: 8.42
});

// Webhook sem token é rejeitado
r = await req('/webhooks/efi?ignorar=', 'POST', {pix: [{txid: charge.txid}]});
assert.equal(r.status, 401);

// Webhook com token, na URL cadastrada (com ignorar=), confirma o pagamento
paid = true;
const hook = (path, txid) => req(path, 'POST', {pix: [{txid, valor: '8.42', endToEndId: 'E123'}]});
r = await hook('/webhooks/efi?token=' + encodeURIComponent(secret) + '&ignorar=', charge.txid);
assert.equal(r.status, 200, await r.clone().text());
order = await (await req('/orders/' + order.id, 'GET', undefined, site)).json();
assert.equal(order.access.paid, false); // homologação não libera download
assert.equal(order.payment.status, 'test_approved');
assert.equal(order.payment.provider, 'efi');
assert.equal(notifications.length,0,'sandbox must not notify as approved');

// Rota legada /webhooks/efi/pix também funciona
seedOrder('ORD-22222222-2222-4222-8222-222222222222');
const order2 = await (await req('/orders/ORD-22222222-2222-4222-8222-222222222222', 'GET', undefined, site)).json();
const charge2 = await (await req('/efi/create', 'POST', {orderId: order2.id, cpf: '52998224725'}, site)).json();
r = await hook('/webhooks/efi/pix?token=' + encodeURIComponent(secret), charge2.txid);
assert.equal(r.status, 200, await r.clone().text());
const status2 = await (await req('/efi/' + charge2.txid + '/status', 'GET', undefined, site)).json();
assert.equal(status2.test, true);
assert.equal(status2.status, 'test_approved');

// Produção: o pagamento aprovado libera o download
r = await req('/admin/efi-settings', 'PUT', {mode: 'live'}, admin);
assert.equal(r.status, 200, await r.clone().text());
assert.equal((await r.json()).webhook_registered, false);
paid=false;
seedOrder('ORD-44444444-4444-4444-8444-444444444444','pending',false);
for(const [id,status] of [['ORD-55555555-5555-4555-8555-555555555555','cancelled'],['ORD-66666666-6666-4666-8666-666666666666','expired'],['ORD-77777777-7777-4777-8777-777777777777','completed']]){
 seedOrder(id,status,false);
 const blocked=await (await req('/orders/'+id,'GET',undefined,site)).json();
 assert.equal(blocked.access.showPayment,false);
 assert.equal((await req('/efi/create','POST',{orderId:id,cpf:'52998224725'},site)).status,409);
}
const liveOrder = await (await req('/orders/ORD-44444444-4444-4444-8444-444444444444', 'GET', undefined, site)).json();
assert.equal(liveOrder.access.showPayment,true);
assert.equal(liveOrder.access.showLinks,false);
assert.equal(liveOrder.items[0].link,null);
const liveCharge = await (await req('/efi/create', 'POST', {orderId: liveOrder.id, cpf: '52998224725'}, site)).json();
assert.ok(liveCharge.txid);
const dup=await (await req('/efi/create','POST',{orderId:liveOrder.id,cpf:'52998224725'},site)).json();
assert.equal(dup.txid,liveCharge.txid);
assert.equal(calls.filter(c=>c.url.endsWith('/v2/cob/'+liveCharge.txid)&&c.opts.method==='PUT').length,1);
assert.equal((await req('/orders/'+liveOrder.id,'PUT',{status:'cancelled'},admin)).status,409);
assert.equal((await req('/orders/'+liveOrder.id,'PUT',{status:'processing'},admin)).status,200);
paid=true;
r = await hook('/webhooks/efi?token=' + encodeURIComponent(secret) + '&ignorar=', liveCharge.txid);
assert.equal(r.status, 200, await r.clone().text());
const paidOrder = await (await req('/orders/' + liveOrder.id, 'GET', undefined, site)).json();
assert.equal(paidOrder.payment.status, 'approved');
assert.equal((await hook('/webhooks/efi?token='+encodeURIComponent(secret)+'&ignorar=',liveCharge.txid)).status,200);
assert.equal(notifications.filter(n=>n.event==='payment_approved'&&n.order_id===liveOrder.id).length,1);
assert.equal(paidOrder.access.paid, true);
assert.equal(paidOrder.status,'processing');
assert.equal(paidOrder.access.showLinks, false);
assert.equal((await req('/download/owner/'+liveOrder.id+'/0','GET',undefined,site)).status,403);
assert.equal((await req('/orders/'+liveOrder.id+'/item/0/link','PUT',{url:'https://example.com/file'},admin)).status,200);
assert.equal((await req('/orders/'+liveOrder.id+'/links/activate-all','PUT',{expiry_hours:24},admin)).status,200);
assert.equal((await req('/download/owner/'+liveOrder.id+'/0','GET',undefined,site)).status,403);
assert.equal((await req('/orders/'+liveOrder.id,'PUT',{status:'ready'},admin)).status,200);
const delivered=await (await req('/orders/'+liveOrder.id,'GET',undefined,site)).json();
assert.equal(delivered.access.showLinks,true);
assert.ok(delivered.items[0].link.proxyUrl);
assert.equal(delivered.items[0].link.url,undefined);
assert.equal((await req('/download/owner/'+liveOrder.id+'/0','GET',undefined,site)).status,302);
const liveStatus = await (await req('/efi/' + liveCharge.txid + '/status', 'GET', undefined, site)).json();
assert.equal(liveStatus.paid, true);
r = await req('/admin/efi-settings', 'PUT', {mode: 'sandbox'}, admin);
assert.equal(r.status, 200);

// Modo proxy (EFI_PROXY_URL + EFI_PROXY_SECRET) também habilita o checkout
const proxyEnv = {...env, EFI_CERT: undefined, EFI_PROXY_URL: 'https://proxy.example.com', EFI_PROXY_SECRET: 'proxy-secret'};
const proxyCalls = [];
const savedFetch = globalThis.fetch;
globalThis.fetch = async (url, opts = {}) => {
 if (String(url).startsWith('https://proxy.example.com/proxy')) {
  assert.equal(opts.headers['x-proxy-secret'], 'proxy-secret');
  const input = JSON.parse(opts.body);
  proxyCalls.push(input);
  return savedFetch('https://pix-h.api.efipay.com.br' + input.path, {
   method: input.method, headers: input.headers, body: input.body == null ? undefined : input.body
  });
 }
 return savedFetch(url, opts);
};
try {
 r = await worker.fetch(new Request(origin + '/api/owner/admin/efi-settings', {
  method: 'GET', headers: {Origin: origin, Cookie: admin}
 }), proxyEnv);
 const proxyInfo = await r.json();
 assert.equal(proxyInfo.cert_bound, true);
 assert.equal(proxyInfo.transport, 'proxy');
 seedOrder('ORD-33333333-3333-4333-8333-333333333333');
 const proxyOrder = await (await worker.fetch(new Request(origin + '/api/owner/orders/ORD-33333333-3333-4333-8333-333333333333', {
  headers: {Origin: origin, Cookie: site}
 }), proxyEnv)).json();
 assert.equal(proxyOrder.pixProvider, 'efi');
 r = await worker.fetch(new Request(origin + '/api/owner/efi/create', {
  method: 'POST', headers: {Origin: origin, Cookie: site, 'Content-Type': 'application/json'},
  body: JSON.stringify({orderId: proxyOrder.id, cpf: '52998224725'})
 }), proxyEnv);
 assert.equal(r.status, 200, await r.clone().text());
 assert.equal((await r.json()).pixQrBase64, 'aGVsbG8=');
 assert.ok(proxyCalls.length >= 2 && proxyCalls.every(c => c.mode === 'sandbox'));
} finally {
 globalThis.fetch = savedFetch;
}

console.log('Efí Pix integration checks passed.');
