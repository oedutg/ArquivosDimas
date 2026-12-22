import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import worker from './owner.mjs';
const sql=new DatabaseSync(':memory:');
sql.exec('CREATE TABLE owner_sessions(token_hash TEXT PRIMARY KEY,email TEXT,expires_at INTEGER);CREATE TABLE owner_login_challenges(nonce_hash TEXT PRIMARY KEY,expires_at INTEGER);CREATE TABLE owner_orders(id TEXT PRIMARY KEY,data TEXT);');
sql.exec(readFileSync(new URL('./migrations/0003_site_orders.sql',import.meta.url),'utf8'));
sql.exec(readFileSync(new URL('./migrations/0004_admin_settings.sql',import.meta.url),'utf8'));
sql.exec(readFileSync(new URL('./migrations/0005_download_log.sql',import.meta.url),'utf8'));
const DB={prepare(q){let args=[];return {bind(...v){args=v;return this},async first(){return sql.prepare(q).get(...args)||null},async all(){return {results:sql.prepare(q).all(...args)}},async run(){return {meta:{changes:Number(sql.prepare(q).run(...args).changes)}}}}},async batch(stmts){sql.exec('BEGIN');try{const results=[];for(const s of stmts)results.push(await s.run());sql.exec('COMMIT');return results}catch(e){sql.exec('ROLLBACK');throw e}}};
const origin='https://test.workers.dev',env={DB,GOOGLE_CLIENT_ID:'test-client',ADMIN_EMAILS:'admin@example.com',PAYMENT_CREDENTIALS_KEY:'1'.repeat(64)};
const key=await crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify']);
const jwk=await crypto.subtle.exportKey('jwk',key.publicKey);jwk.kid='test';jwk.alg='RS256';globalThis.fetch=async(url,opts)=>{
 if(url==='https://api.mercadolibre.com/users/me'){assert.equal(opts.headers.Authorization,'Bearer fake-mp-token');return Response.json({id:123});}
 if(url==='https://api-m.sandbox.paypal.com/v1/oauth2/token'){assert.equal(opts.headers.Authorization,'Basic '+btoa('fake-client:fake-secret'));return Response.json({access_token:'fake-oauth'});}
 if(url==='https://api-m.sandbox.paypal.com/v1/notifications/webhooks/fake-webhook'){assert.equal(opts.headers.Authorization,'Bearer fake-oauth');return Response.json({event_types:[{name:'*'}]});}
 return Response.json({keys:[jwk]});
};
const b64=x=>Buffer.from(x).toString('base64url');
async function jwt(nonce,email,sub){const t=Math.floor(Date.now()/1000),s=b64(JSON.stringify({alg:'RS256',kid:'test'}))+'.'+b64(JSON.stringify({iss:'https://accounts.google.com',aud:'test-client',iat:t,exp:t+300,nonce,email,sub,email_verified:true,name:'Test'}));return s+'.'+b64(await crypto.subtle.sign('RSASSA-PKCS1-v1_5',key.privateKey,new TextEncoder().encode(s)))}
const req=(path,method='GET',data,cookie='',source=origin)=>worker.fetch(new Request(origin+'/api/owner'+path,{method,headers:{Origin:source,Cookie:cookie,'Content-Type':'application/json'},...(data===undefined?{}:{body:JSON.stringify(data)})}),env);
const cookie=(r,key)=>r.headers.getSetCookie().map(x=>x.split(';')[0]).find(s=>s.startsWith(key+'='));
async function login(email,sub,admin=false){const p=admin?'':'/site',cfg=await req(p+'/config'),{nonce}=await cfg.json(),c=cookie(cfg,admin?'owner_nonce':'site_nonce'),credential=await jwt(nonce,email,sub),r=await req(p+'/login','POST',{nonce,credential},c);if(!admin)assert.equal(c,undefined,'site login must work without a challenge cookie');assert.equal(r.status,200,await r.clone().text());assert.equal((await req(p+'/login','POST',{nonce,credential},c)).status,401,'nonce cannot be replayed');return cookie(r,admin?'owner_session':'site_session')}
const a=await login('visitor@example.com','user1'),b=await login('other@example.com','user2'),admin=await login('admin@example.com','admin',true);
assert.equal((await req('/admin/orders','GET',undefined,a)).status,401);
assert.equal((await req('/admin/payment-settings','GET',undefined,a)).status,401);
assert.equal((await req('/admin/payment-settings','PUT',{base_amount:10,fee_percent:5},admin)).status,200);
assert.equal((await (await req('/admin/payment-settings','GET',undefined,admin)).json()).base_amount,10);
const encryptionKey=env.PAYMENT_CREDENTIALS_KEY;
delete env.PAYMENT_CREDENTIALS_KEY;
assert.equal((await req('/admin/payment-settings','PUT',{mp_access_token:'must-not-store'},admin)).status,400);
assert.equal(sql.prepare("SELECT count(*) AS n FROM owner_admin_settings WHERE key='payment_credentials_v1_mp'").get().n,0);
env.PAYMENT_CREDENTIALS_KEY=encryptionKey;
assert.equal((await req('/admin/payment-settings','PUT',{mp_access_token:'fake-mp-token',mp_public_key:'fake-public',mp_webhook_secret:'fake-wh-secret'},admin)).status,200);
const savedMp=await (await req('/admin/payment-settings','GET',undefined,admin)).json();
assert.equal(savedMp.mp_configured,true);assert.equal(savedMp.mp_webhook_configured,true);assert.ok(!JSON.stringify(savedMp).includes('fake-mp-token'));assert.ok(!JSON.stringify(savedMp).includes('fake-wh-secret'));
assert.equal((await req('/admin/payment-settings/test','POST',{},admin)).status,200);
assert.equal((await req('/admin/payment-settings','PUT',{mp_access_token:'bad'},a)).status,401);
assert.equal((await req('/admin/paypal-settings','PUT',{sandbox:{client_id:'fake-client',client_secret:'fake-secret',webhook_id:'fake-webhook'}},admin)).status,200);
const pp=await (await req('/admin/paypal-settings','GET',undefined,admin)).json();
assert.equal(pp.sandbox.configured,true);assert.equal(pp.live.configured,false);assert.ok(!JSON.stringify(pp).includes('fake-secret'));assert.equal(pp.payments_enabled,false);
const ppTest=await (await req('/admin/paypal-settings/test','POST',{mode:'sandbox'},admin)).json();assert.equal(ppTest.ok,true);assert.equal(ppTest.webhook,'ok');
const storedCreds=JSON.stringify(sql.prepare("SELECT data FROM owner_admin_settings WHERE key LIKE 'payment_credentials_v1_%'").all());
for(const s of ['fake-mp-token','fake-wh-secret','fake-secret','fake-client','fake-webhook'])assert.ok(!storedCreds.includes(s));
assert.equal((await req('/admin/paypal-settings','PUT',{mode:'live',confirm_live:true},admin)).status,400);
assert.equal((await req('/admin/paypal-settings','PUT',{sandbox:{remove:true}},admin)).status,200);
assert.equal((await req('/admin/payment-settings','PUT',{remove_credentials:true},admin)).status,200);
assert.equal((await (await req('/admin/payment-settings','GET',undefined,admin)).json()).mp_configured,false);
assert.equal((await (await req('/admin/paypal-settings','GET',undefined,admin)).json()).sandbox.configured,false);
assert.equal((await req('/admin/external-settings','PUT',{base_amount:5,fee_percent:2,currency:'USD'},admin)).status,200);
assert.equal((await req('/admin/user-pricing/visitor%40example.com','PUT',{mp:{base_amount:'8',discount:''},paypal:{base_amount:'',currency:'USD',discount:'1'}},admin)).status,200);
const prices=await (await req('/admin/user-pricing/visitor%40example.com','GET',undefined,admin)).json();
assert.equal(prices.pricing.mp.base_amount,8);
assert.equal(prices.global.mp.base_amount,10);
assert.equal((await req('/admin/user-pricing/visitor%40example.com','DELETE',undefined,admin)).status,200);
assert.equal((await (await req('/session','GET',undefined,admin)).json()).name,'Test');
assert.equal((await req('/orders')).status,401);
assert.equal((await req('/site/session','GET',undefined,a)).status,200);
const payload={user:{email:'fake@example.com'},contact:{channel:'email',value:'visitor@example.com'},items:[{id:'123',sport:'football',label:'Example',link:{url:'https://bad.example'}}]};
assert.equal((await req('/orders','POST',payload,a,'https://evil.example')).status,403);
const create=await req('/orders','POST',payload,a);assert.equal(create.status,201,await create.clone().text());const {orderId:id}=await create.json();
const listing=await req('/admin/orders','GET',undefined,admin);assert.equal(listing.status,200);assert.equal((await listing.json()).orders[0].id,id);
const get=async c=>(await (await req('/orders/'+id,'GET',undefined,c)).json());
assert.equal((await get(a)).user.email,'visitor@example.com');
assert.equal((await get(a)).items[0].link,null);
assert.equal((await req('/orders/'+id,'GET',undefined,b)).status,404);
assert.equal((await (await req('/orders','GET',undefined,b)).json()).orders.length,0);
const createSecond=await req('/orders','POST',payload,b);assert.equal(createSecond.status,201);
const aList=await (await req('/admin/orders','GET',undefined,admin)).json();assert.equal(aList.orders.length,2);assert.equal(aList.orders.filter(o=>o.status==='pending').length,2);

assert.equal((await req('/orders/'+id,'PUT',{status:'ready',paymentAccessGranted:true},a)).status,401);
assert.equal((await req('/orders/'+id+'/admin','GET',undefined,admin)).status,200);
assert.equal((await req('/orders/'+id+'/item/0/link','PUT',{url:'https://example.com/file'},admin)).status,200);
assert.equal((await req('/orders/'+id+'/links/activate-all','PUT',{expiry_hours:24},admin)).status,200);
assert.equal((await get(a)).items[0].link.url,undefined);
assert.equal((await req('/orders/'+id,'PUT',{status:'ready',paymentAccessGranted:true},admin)).status,200);
const proxy=(await get(a)).items[0].link.proxyUrl;
assert.equal(proxy,'/api/owner/download/owner/'+id+'/0');
assert.equal((await req('/download/owner/'+id+'/0','GET',undefined,b)).status,404);
const dl=await req('/download/owner/'+id+'/0','GET',undefined,a);assert.equal(dl.status,302);assert.equal(dl.headers.get('location'),'https://example.com/file');
const adm=await req('/download/admin/'+id+'/0','GET',undefined,admin);assert.equal(adm.status,302);
assert.equal((await req('/download/admin/'+id+'/0','GET',undefined,a)).status,401);
const summary=await (await req('/admin/downloads/summary','GET',undefined,admin)).json();assert.equal(summary.totals.downloads,2);
const log=await (await req('/admin/downloads?limit=1','GET',undefined,admin)).json();assert.equal(log.events.length,1);assert.ok(log.nextCursor);
const second=await (await req('/admin/downloads?limit=1&cursor='+log.nextCursor,'GET',undefined,admin)).json();assert.equal(second.events.length,1);assert.equal(second.nextCursor,null);
assert.equal((await req('/admin/downloads/summary','GET',undefined,a)).status,401);
assert.equal((await req('/orders/'+id+'/links/disable-all','PUT',undefined,admin)).status,200);
assert.equal((await get(a)).items[0].link.url,undefined);
assert.equal((await req('/site/logout','POST',{},a)).status,200);
assert.equal((await req('/orders','GET',undefined,a)).status,401);
assert.equal((await req('/orders/'+id,'DELETE',undefined,admin)).status,200);
console.log('PASS: Google login, session isolation, CSRF, orders, admin permissions, payment credential encryption, provider tests, removal, link gating, logout, delete.');


