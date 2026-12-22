import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import worker from './owner.mjs';
const sql=new DatabaseSync(':memory:');
sql.exec('CREATE TABLE owner_sessions(token_hash TEXT PRIMARY KEY,email TEXT,expires_at INTEGER);CREATE TABLE owner_login_challenges(nonce_hash TEXT PRIMARY KEY,expires_at INTEGER);CREATE TABLE owner_orders(id TEXT PRIMARY KEY,data TEXT);');
sql.exec(readFileSync(new URL('./migrations/0003_site_orders.sql',import.meta.url),'utf8'));
sql.exec(readFileSync(new URL('./migrations/0004_admin_settings.sql',import.meta.url),'utf8'));
sql.exec(readFileSync(new URL('./migrations/0005_download_log.sql',import.meta.url),'utf8'));
sql.exec(readFileSync(new URL('./migrations/0006_payment_indexes.sql',import.meta.url),'utf8'));
const DB={prepare(q){let args=[];return {bind(...v){args=v;return this},async first(){return sql.prepare(q).get(...args)||null},async all(){return {results:sql.prepare(q).all(...args)}},async run(){return {meta:{changes:Number(sql.prepare(q).run(...args).changes)}}}}},async batch(stmts){sql.exec('BEGIN');try{const results=[];for(const s of stmts)results.push(await s.run());sql.exec('COMMIT');return results}catch(e){sql.exec('ROLLBACK');throw e}}};
const origin='https://test.workers.dev',env={DB,GOOGLE_CLIENT_ID:'test-client',ADMIN_EMAILS:'admin@example.com',PAYMENT_CREDENTIALS_KEY:'1'.repeat(64)};
const key=await crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify']);
let mpCreated=0,ppCreated=0,ppCaptured=0,mpOrderId,ppOrderId,mpApproved=false,ppApproved=false,ppMode='sandbox',fakePpId='PP123',mpBadAmount=false,mpTestMode='ok';
const jwk=await crypto.subtle.exportKey('jwk',key.publicKey);jwk.kid='test';jwk.alg='RS256';globalThis.fetch=async(url,opts)=>{
 if(url==='https://api.mercadopago.com/v1/payments'&&opts.method==='POST'){
   mpCreated++;const b=JSON.parse(opts.body);mpOrderId=b.external_reference;
   assert.equal(b.transaction_amount,8.42);assert.equal(b.payer.identification.number,'52998224725');assert.ok(opts.headers['X-Idempotency-Key']);
   return Response.json({id:123456,external_reference:mpOrderId,currency_id:'BRL',payment_method_id:'pix',transaction_amount:8.42,status:'pending',point_of_interaction:{transaction_data:{qr_code:'fake-pix',qr_code_base64:'YWJj'}}});
 }
 if(url==='https://api.mercadopago.com/v1/payments/123456')return Response.json({id:123456,external_reference:mpOrderId,currency_id:'BRL',payment_method_id:'pix',transaction_amount:mpBadAmount?0.01:8.42,status:mpApproved?'approved':'pending',live_mode:true});
 if(url.endsWith('/v2/checkout/orders')&&opts.method==='POST'){
   ppCreated++;const b=JSON.parse(opts.body);ppOrderId=b.purchase_units[0].custom_id;ppMode=url.includes('sandbox')?'sandbox':'live';
   assert.equal(b.purchase_units[0].amount.value,'5.00');assert.ok(opts.headers['PayPal-Request-Id']);
   fakePpId=ppMode==='sandbox'?'PP123':'PP456';return Response.json({id:fakePpId,links:[{rel:'payer-action',href:(ppMode==='sandbox'?'https://www.sandbox.paypal.com':'https://www.paypal.com')+'/checkoutnow?token='+fakePpId}]});
 }
 if(url.endsWith('/v2/checkout/orders/'+fakePpId+'/capture')){ppCaptured++;ppApproved=true;return Response.json({status:'COMPLETED'});}
 if(url.endsWith('/v2/checkout/orders/'+fakePpId))return Response.json({id:fakePpId,status:ppApproved?'COMPLETED':'APPROVED',purchase_units:[{custom_id:ppOrderId,amount:{currency_code:'USD',value:'5.00'},payments:{captures:ppApproved?[{id:'CAP123',status:'COMPLETED',amount:{currency_code:'USD',value:'5.00'}}]:[]}}]});
 if(url.endsWith('/v1/notifications/verify-webhook-signature'))return Response.json({verification_status:'SUCCESS'});
 if(url==='https://api-m.paypal.com/v1/oauth2/token')return Response.json({access_token:'fake-live'});
 if(url==='https://api.mercadopago.com/v1/payment_methods'){assert.equal(opts.headers.Authorization,'Bearer fake-mp-token');if(mpTestMode==='network')throw new Error('secret-diagnostic-must-not-leak');if(mpTestMode==='refused')return new Response('',{status:401});if(mpTestMode==='no_pix')return Response.json([{id:'credit_card',status:'active'}]);return Response.json([{id:'pix',status:'active'}]);}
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
const testedMp=await (await req('/admin/payment-settings/test','POST',{},admin)).json();assert.equal(testedMp.ok,true);assert.equal(testedMp.pix,true);assert.equal(testedMp.webhook_configured,true);
mpTestMode='no_pix';assert.equal((await (await req('/admin/payment-settings/test','POST',{},admin)).json()).pix,false);
mpTestMode='refused';assert.equal((await req('/admin/payment-settings/test','POST',{},admin)).status,422);
mpTestMode='network';const failedMp=await req('/admin/payment-settings/test','POST',{},admin);assert.equal(failedMp.status,502);assert.ok(!(await failedMp.text()).includes('secret-diagnostic'));
mpTestMode='ok';
assert.equal((await req('/admin/payment-settings','PUT',{mp_access_token:'bad'},a)).status,401);
assert.equal((await req('/admin/paypal-settings','PUT',{sandbox:{client_id:'fake-client',client_secret:'fake-secret',webhook_id:'fake-webhook'}},admin)).status,200);
const pp=await (await req('/admin/paypal-settings','GET',undefined,admin)).json();
assert.equal(pp.sandbox.configured,true);assert.equal(pp.live.configured,false);assert.ok(!JSON.stringify(pp).includes('fake-secret'));assert.equal(pp.payments_enabled,true);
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
// Realistic simulated payment workflow: ready order, server pricing, no release before provider confirmation.
assert.equal((await req('/admin/payment-settings','PUT',{mp_access_token:'fake-mp-token',mp_public_key:'fake-public',mp_webhook_secret:'fake-wh-secret'},admin)).status,200);
assert.equal((await req('/admin/user-pricing/visitor%40example.com','PUT',{mp:{base_amount:8},paypal:{}},admin)).status,200);
const pixId=(await (await req('/orders','POST',payload,a)).json()).orderId;
assert.equal((await req('/orders/'+pixId,'PUT',{status:'ready'},admin)).status,200);
assert.equal((await req('/orders/'+pixId+'/item/0/link','PUT',{url:'https://example.com/pix'},admin)).status,200);
assert.equal((await req('/orders/'+pixId+'/links/activate-all','PUT',{expiry_hours:24},admin)).status,200);
assert.equal((await req('/payments/create','POST',{orderId:pixId,cpf:'52998224725'},b)).status,404);
assert.equal((await req('/download/owner/'+pixId+'/0','GET',undefined,a)).status,403);
const px=await req('/payments/create','POST',{orderId:pixId,cpf:'52998224725',amount:0.01},a);
assert.equal(px.status,200,await px.clone().text());assert.equal((await px.json()).amount,8.42);
assert.equal((await req('/payments/create','POST',{orderId:pixId,cpf:'52998224725'},a)).status,200);assert.equal(mpCreated,1);
assert.equal((await req('/orders/'+pixId,'PUT',{paymentAmount:1},admin)).status,409);
assert.equal((await req('/payments/123456/status','GET',undefined,b)).status,404);
assert.equal((await req('/webhooks/mercadopago?data.id=123456','POST',{},'', 'https://evil.example')).status,401);
mpApproved=true;
const ts='1234567890',rid='test-request',mk=await crypto.subtle.importKey('raw',new TextEncoder().encode('fake-wh-secret'),{name:'HMAC',hash:'SHA-256'},false,['sign']);
const sig=Buffer.from(await crypto.subtle.sign('HMAC',mk,new TextEncoder().encode('id:123456;request-id:'+rid+';ts:'+ts+';'))).toString('hex');
const hook=()=>worker.fetch(new Request(origin+'/api/owner/webhooks/mercadopago?data.id=123456',{method:'POST',headers:{'x-request-id':rid,'x-signature':'ts='+ts+',v1='+sig}}),env);
mpBadAmount=true;assert.equal((await hook()).status,503);assert.equal((await req('/download/owner/'+pixId+'/0','GET',undefined,a)).status,403);mpBadAmount=false;
assert.equal((await hook()).status,200);assert.equal((await hook()).status,200);
assert.equal((await (await req('/payments/123456/status','GET',undefined,a)).json()).paid,true);
assert.equal((await req('/download/owner/'+pixId+'/0','GET',undefined,a)).status,302);
assert.equal((await req('/admin/paypal-settings','PUT',{sandbox:{client_id:'fake-client',client_secret:'fake-secret',webhook_id:'fake-webhook'}},admin)).status,200);
const adminSite=await login('admin@example.com','admin-site');
const ppId=(await (await req('/orders','POST',payload,adminSite)).json()).orderId;
assert.equal((await req('/orders/'+ppId,'PUT',{status:'ready',paymentExternal:true,externalDue:{amount:5,currency:'USD'}},admin)).status,200);
const ppCreate=await req('/paypal/create','POST',{orderId:ppId},adminSite);assert.equal(ppCreate.status,200,await ppCreate.clone().text());
assert.equal((await req('/paypal/create','POST',{orderId:ppId},adminSite)).status,200);assert.equal(ppCreated,1);
assert.equal((await req('/paypal/capture','POST',{token:'PP123'},a)).status,404);
const ppRes=await (await req('/paypal/capture','POST',{token:'PP123'},adminSite)).json();assert.equal(ppRes.test,true);assert.equal(ppRes.paid,false);assert.equal(ppCaptured,1);
assert.equal((await (await req('/orders/'+ppId,'GET',undefined,adminSite)).json()).access.paid,false);
assert.equal((await req('/paypal/capture','POST',{token:'PP123'},adminSite)).status,200);assert.equal(ppCaptured,1);
assert.equal((await req('/admin/paypal-settings','PUT',{live:{client_id:'live-client',client_secret:'live-secret',webhook_id:'live-webhook'},mode:'live',confirm_live:true},admin)).status,200);
ppApproved=false;
const liveId=(await (await req('/orders','POST',payload,b)).json()).orderId;
assert.equal((await req('/orders/'+liveId,'PUT',{status:'ready',paymentExternal:true,externalDue:{amount:5,currency:'USD'}},admin)).status,200);
assert.equal((await req('/orders/'+liveId+'/item/0/link','PUT',{url:'https://example.com/paypal'},admin)).status,200);
assert.equal((await req('/orders/'+liveId+'/links/activate-all','PUT',{expiry_hours:24},admin)).status,200);
assert.equal((await req('/paypal/create','POST',{orderId:liveId},b)).status,200);
const ppWebhook=()=>worker.fetch(new Request(origin+'/api/owner/webhooks/paypal/live',{method:'POST',headers:{'Content-Type':'application/json','paypal-auth-algo':'SHA256withRSA','paypal-cert-url':'https://api.paypal.com/cert','paypal-transmission-id':'mock','paypal-transmission-sig':'mock','paypal-transmission-time':'mock'},body:JSON.stringify({event_type:'CHECKOUT.ORDER.APPROVED',resource:{id:'PP456'}})}),env);
assert.equal((await ppWebhook()).status,200);assert.equal((await ppWebhook()).status,200);assert.equal(ppCaptured,2);
assert.equal((await (await req('/orders/'+liveId,'GET',undefined,b)).json()).access.paid,true);
assert.equal((await req('/download/owner/'+liveId+'/0','GET',undefined,b)).status,302);
assert.equal((await req('/site/logout','POST',{},a)).status,200);
assert.equal((await req('/orders','GET',undefined,a)).status,401);
assert.equal((await req('/orders/'+id,'DELETE',undefined,admin)).status,200);
console.log('PASS: Google login, session isolation, CSRF, orders, admin permissions, payment credential encryption, mocked Pix and PayPal checkout, verified webhooks, idempotency, sandbox isolation, link gating, logout, delete.');


