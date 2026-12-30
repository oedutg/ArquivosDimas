import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import worker from './owner.mjs';
import {validateMicrosoftToken,safeReturn} from './microsoft-auth.mjs';
const sql=new DatabaseSync(':memory:');
sql.exec("PRAGMA foreign_keys=ON; CREATE TABLE owner_sessions(token_hash TEXT PRIMARY KEY,email TEXT,expires_at INTEGER);CREATE TABLE owner_login_challenges(nonce_hash TEXT PRIMARY KEY,expires_at INTEGER);CREATE TABLE owner_orders(id TEXT PRIMARY KEY,data TEXT);");
for(const f of ['0003_site_orders','0004_admin_settings','0005_download_log','0006_payment_indexes','0007_catalog','0008_manual_auth','0009_catalog_public_ids','0010_browse_competitions','0011_catalog_sports','0012_catalog_changelog','0013_customer_accounts'])sql.exec(readFileSync(new URL('./migrations/'+f+'.sql',import.meta.url),'utf8'));
const t=Math.floor(Date.now()/1000), email='admin@example.com';
sql.prepare("INSERT INTO owner_customer_accounts(id,name,email,email_verified,created_at) VALUES('g','Google',?,1,?)").run(email,t);
sql.prepare("INSERT INTO owner_customer_identities(subject,account_id,provider,email) VALUES('g','g','google',?)").run(email);
const before=sql.prepare('SELECT * FROM owner_customer_identities').all();
sql.exec(readFileSync(new URL('./migrations/0014_microsoft_auth.sql',import.meta.url),'utf8'));
assert.deepEqual(sql.prepare('SELECT * FROM owner_customer_identities').all(),before);
assert.deepEqual(sql.prepare('PRAGMA foreign_key_check').all(),[]);
const DB={prepare(q){let args=[];return{bind(...v){args=v;return this},async first(){return sql.prepare(q).get(...args)||null},async all(){return{results:sql.prepare(q).all(...args)}},async run(){return{meta:{changes:Number(sql.prepare(q).run(...args).changes)}}}}},async batch(stmts){sql.exec('BEGIN');try{const result=[];for(const s of stmts)result.push(await s.run());sql.exec('COMMIT');return result}catch(e){sql.exec('ROLLBACK');throw e}}};
const origin='https://arquivos.arthurdimas.com.br',prefix='/api/owner/site',base=prefix+'/microsoft',env={DB,GOOGLE_CLIENT_ID:'google',ADMIN_EMAILS:email,MICROSOFT_CLIENT_ID:'ms-client',MICROSOFT_CLIENT_SECRET:'test-secret',TURNSTILE_SECRET:'fake',PASSWORD_PEPPER:'11'.repeat(32)};
const req=(path,method='GET',data,cookie='',source=origin)=>worker.fetch(new Request(origin+path,{method,headers:{Origin:source,Cookie:cookie,'Content-Type':'application/json'},...(data===undefined?{}:{body:JSON.stringify(data)})}),env);
const key=await crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify']);
const jwk=await crypto.subtle.exportKey('jwk',key.publicKey);Object.assign(jwk,{kid:'ms',alg:'RS256',issuer:'https://login.microsoftonline.com/{tenantid}/v2.0'});
let tid='9188040d-6c67-4c5b-b112-36a304b66dad',nonce='',verifierChallenge='',subject='ms-identity',overrides={};
const b64=x=>Buffer.from(x).toString('base64url');
async function jwt(over={}){
 const payload={iss:'https://login.microsoftonline.com/'+tid+'/v2.0',tid,ver:'2.0',aud:'ms-client',iat:t,nbf:t-1,exp:t+3600,nonce,email,sub:subject,name:'MS Test',...over};
 const data=b64(JSON.stringify({alg:'RS256',kid:'ms'}))+'.'+b64(JSON.stringify(payload));
 return data+'.'+b64(await crypto.subtle.sign('RSASSA-PKCS1-v1_5',key.privateKey,new TextEncoder().encode(data)));
}
const actualFetch=globalThis.fetch;
globalThis.fetch=async(url,options)=>{
 if(url==='https://challenges.cloudflare.com/turnstile/v0/siteverify')return Response.json({success:true,hostname:new URL(origin).hostname,action:String(options.body.get('response')).startsWith('s')?'signup':'login'});
 if(url==='https://www.googleapis.com/oauth2/v3/certs')return Response.json({keys:[jwk]});
 if(url.endsWith('/keys'))return Response.json({keys:[jwk]});
 if(url.endsWith('/token')){
  assert.equal(options.body.get('client_secret'),'test-secret');
  assert.equal(options.body.get('redirect_uri'),origin+base+'/callback');
  assert.equal(b64(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(options.body.get('code_verifier')))),verifierChallenge);
  return Response.json({id_token:await jwt(overrides)});
 }
 throw Error('unexpected fetch '+url);
};
const getCookie=(r,name)=>r.headers.getSetCookie().find(v=>v.startsWith(name+'=')).split(';')[0];
const loginGoogleToken='a'.repeat(64), googleHash=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(loginGoogleToken))).toString('hex');
sql.prepare('INSERT INTO owner_site_sessions(token_hash,google_sub,profile,expires_at) VALUES(?,?,?,?)').run(googleHash,'g',JSON.stringify({provider:'google',email,name:'Google',isAdmin:true}),t+3600);
const gCookie='site_session='+loginGoogleToken;
async function start(mode='login',cookie=''){
 const r=await req(base+'/start','POST',{mode,next:'/my-requests.html'},cookie);assert.equal(r.status,200,await r.clone().text());
 const url=new URL((await r.json()).url);nonce=url.searchParams.get('nonce');verifierChallenge=url.searchParams.get('code_challenge');assert.equal(url.searchParams.get('code_challenge_method'),'S256');assert.equal(url.searchParams.get('scope'),'openid profile email');assert.ok(!url.href.includes('test-secret'));
 return {cookie:getCookie(r,'ms_flow'),path:base+'/callback?code=code&state='+url.searchParams.get('state')};
}
async function linkedGoogleProof(cookie,googleSubject,googleEmail=email){
 const challenge=await (await req(prefix+'/account/google-challenge','POST',{},cookie)).json();
 const data=b64(JSON.stringify({alg:'RS256',kid:'ms'}))+'.'+b64(JSON.stringify({iss:'https://accounts.google.com',aud:'google',iat:t,exp:t+3600,nonce:challenge.nonce,email:googleEmail,email_verified:true,sub:googleSubject,name:'Google Verified'}));
 const credential=data+'.'+b64(await crypto.subtle.sign('RSASSA-PKCS1-v1_5',key.privateKey,new TextEncoder().encode(data)));
 return {nonce:challenge.nonce,credential};
}
try{
 assert.equal(safeReturn('//evil.example'),'/account.html');assert.equal(safeReturn('/\\evil.example'),'/account.html');assert.equal(safeReturn('/admin.html'),'/account.html');assert.equal(safeReturn('/my-requests.html?x=1'),'/my-requests.html?x=1');
 assert.equal((await (await req(prefix+'/providers')).json()).microsoft,true);
 const otherOrigin='https://arthurdimas.com.br';
 const other=await worker.fetch(new Request(otherOrigin+prefix+'/providers'),env);assert.equal(other.status,200);assert.equal((await other.json()).microsoft,false);
 const otherStart=await worker.fetch(new Request(otherOrigin+base+'/start',{method:'POST',headers:{Origin:otherOrigin,'Content-Type':'application/json'},body:JSON.stringify({mode:'login'})}),env);assert.equal(otherStart.status,503);
 assert.equal((await req(base+'/start','POST',{mode:'login'},'','https://evil.example')).status,403);
 assert.equal((await req(base+'/start','POST',{mode:'link'})).status,401);
 const flow=await start();assert.match((await req(flow.path,'GET',undefined,'')).headers.get('Location'),/result=error/);
 const callback=await req(flow.path,'GET',undefined,flow.cookie);assert.equal(callback.status,303);assert.match(callback.headers.get('Location'),/result=login/);
 const msCookie=getCookie(callback,'site_session');assert.match((await req(flow.path,'GET',undefined,flow.cookie)).headers.get('Location'),/result=error/);
 const session=await (await req(prefix+'/session','GET',undefined,msCookie)).json();assert.equal(session.user.provider,'microsoft');assert.equal(session.user.isAdmin,false);assert.equal(session.user.emailVerified,false);
 assert.equal((await req('/api/owner/admin/orders','GET',undefined,msCookie)).status,401);
 const msAccount=(await (await req(prefix+'/account','GET',undefined,msCookie)).json()).account;assert.notEqual(msAccount.id,'g');assert.equal(msAccount.email_verified,0);
 const noPasswordProof=await linkedGoogleProof(msCookie,'g');
 const noPassword=await req(prefix+'/account/create-password','POST',{...noPasswordProof,password:'synthetic-pass',confirm:'synthetic-pass'},msCookie);assert.equal(noPassword.status,403);
 const noGoogleProof=await linkedGoogleProof(msCookie,'g');
 const noGoogleLink=await req(prefix+'/account/link','POST',{...noGoogleProof,email,password:'not-a-real-password'},msCookie);
 assert.equal(noGoogleLink.status,403);assert.match((await noGoogleLink.json()).error,/Google já vinculada/);

 sql.prepare('INSERT INTO owner_orders(id,data) VALUES(?,?)').run('ORD-00000000-0000-0000-0000-000000000001',JSON.stringify({id:'ORD-00000000-0000-0000-0000-000000000001',items:[],user:{provider:'microsoft',email},status:'pending'}));
 sql.prepare('INSERT INTO owner_order_identity(order_id,google_sub,created_at) VALUES(?,?,?)').run('ORD-00000000-0000-0000-0000-000000000001',msAccount.id,t);
 const link=await start('link',gCookie),proof=await req(link.path,'GET',undefined,link.cookie);
 assert.match(proof.headers.get('Location'),/result=link/);
 const linkCookie=getCookie(proof,'ms_link');
 assert.equal((await req(base+'/finish','POST',{},linkCookie+'; '+msCookie)).status,403);
 assert.equal((await req(base+'/finish','POST',{},linkCookie+'; '+gCookie)).status,200);
 assert.equal((await req(base+'/finish','POST',{},linkCookie+'; '+gCookie)).status,403);
 assert.equal((await req(prefix+'/session','GET',undefined,msCookie)).status,401);
 const linked=(await (await req(prefix+'/account','GET',undefined,gCookie)).json()).account;assert.equal(linked.identities.length,2);assert.equal(linked.email_verified,1);
 assert.equal(sql.prepare('SELECT account_id FROM owner_customer_identities WHERE subject=?').get(msAccount.id).account_id,'g');
 assert.equal((await (await req('/api/owner/orders','GET',undefined,gCookie)).json()).orders.length,1);
 const relogin=await start(),res=await req(relogin.path,'GET',undefined,relogin.cookie),newMs=getCookie(res,'site_session');
 assert.equal((await (await req(prefix+'/account','GET',undefined,newMs)).json()).account.id,'g');
 assert.equal((await (await req('/api/owner/orders','GET',undefined,newMs)).json()).orders.length,1);
 for(const bad of [{aud:'other'},{nonce:'wrong'},{exp:t-1},{iss:'https://evil.example'},{tid:'invalid'}]){
   const token=await jwt(bad);await assert.rejects(()=>validateMicrosoftToken(token,env,nonce));
 }
 const token=await jwt();await assert.rejects(()=>validateMicrosoftToken(token.slice(0,-10)+'AAAAAAAAAA',env,nonce));
 const issuer=jwk.issuer;jwk.issuer='https://login.microsoftonline.com/wrong/v2.0';await assert.rejects(()=>validateMicrosoftToken(token,env,nonce));jwk.issuer=issuer;
 subject='another-ms';const conflict=await start('link',gCookie),confProof=await req(conflict.path,'GET',undefined,conflict.cookie);
 assert.equal((await req(base+'/finish','POST',{},getCookie(confProof,'ms_link')+'; '+gCookie)).status,409);
 assert.equal(sql.prepare('SELECT count(*) n FROM owner_customer_identities').get().n,2);
 // Reverse link: a Microsoft-first customer can prove a Google account without a manual password.
 subject='ms-first';const reverseLogin=await start(),reverseRes=await req(reverseLogin.path,'GET',undefined,reverseLogin.cookie),reverseCookie=getCookie(reverseRes,'site_session');
 const challenge=await (await req(prefix+'/account/google-challenge','POST',{},reverseCookie)).json();
 async function googleToken(sub){
  const data=b64(JSON.stringify({alg:'RS256',kid:'ms'}))+'.'+b64(JSON.stringify({iss:'https://accounts.google.com',aud:'google',iat:t,exp:t+3600,nonce:challenge.nonce,email:'new-google@example.com',email_verified:true,sub,name:'Google Verified'}));
  return data+'.'+b64(await crypto.subtle.sign('RSASSA-PKCS1-v1_5',key.privateKey,new TextEncoder().encode(data)));
 }
 const reverseProof=await googleToken('new-google');
 const reverseLink=await req(prefix+'/account/link-google','POST',{nonce:challenge.nonce,credential:reverseProof},reverseCookie);
 assert.equal(reverseLink.status,200,await reverseLink.clone().text());const reverseAccount=(await reverseLink.json()).account;
 assert.equal(reverseAccount.email_verified,1);assert.equal(reverseAccount.identities.length,2);
 assert.equal((await req(prefix+'/account/link-google','POST',{nonce:challenge.nonce,credential:reverseProof},reverseCookie)).status,403);
 // Create a new manual credential on the existing, Google-verified Microsoft
 // account without creating or merging a new customer, and keep all its orders.
 const createdEmail='new-google@example.com',createdPassword='synthetic-created-pass';
 const reverseOrder='ORD-00000000-0000-0000-0000-000000000003';
 sql.prepare('INSERT INTO owner_orders(id,data) VALUES(?,?)').run(reverseOrder,JSON.stringify({id:reverseOrder,items:[],user:{provider:'microsoft',email:createdEmail},status:'pending'}));
 sql.prepare('INSERT INTO owner_order_identity(order_id,google_sub,created_at) VALUES(?,?,?)').run(reverseOrder,reverseAccount.id,t);
 const countBefore=sql.prepare('SELECT COUNT(*) n FROM owner_customer_accounts').get().n;
 const badCreateProof=await linkedGoogleProof(reverseCookie,'g',email);
 assert.equal((await req(prefix+'/account/create-password','POST',{...badCreateProof,password:createdPassword,confirm:createdPassword},reverseCookie)).status,403);
 const weakCreateProof=await linkedGoogleProof(reverseCookie,'new-google',createdEmail);
 assert.equal((await req(prefix+'/account/create-password','POST',{...weakCreateProof,password:'short',confirm:'short'},reverseCookie)).status,400);
 assert.equal((await req(prefix+'/account/create-password','POST',{...weakCreateProof,password:createdPassword,confirm:createdPassword},reverseCookie)).status,403);
 const createProof=await linkedGoogleProof(reverseCookie,'new-google',createdEmail);
 const create=await req(prefix+'/account/create-password','POST',{...createProof,email:'ignored@example.com',password:createdPassword,confirm:createdPassword},reverseCookie);
 assert.equal(create.status,200,await create.clone().text());const createdAccount=(await create.json()).account;
 assert.equal(createdAccount.id,reverseAccount.id);assert.deepEqual(createdAccount.identities.map(i=>i.provider).sort(),['google','manual','microsoft']);
 assert.equal(sql.prepare('SELECT COUNT(*) n FROM owner_customer_accounts').get().n,countBefore);
 assert.equal(sql.prepare('SELECT COUNT(*) n FROM owner_site_accounts WHERE email=?').get(createdEmail).n,1);
 assert.equal(sql.prepare('SELECT COUNT(*) n FROM owner_site_accounts WHERE email=?').get('ignored@example.com').n,0);
 const repeatProof=await linkedGoogleProof(reverseCookie,'new-google',createdEmail);
 assert.equal((await req(prefix+'/account/create-password','POST',{...repeatProof,password:'another-password',confirm:'another-password'},reverseCookie)).status,409);
 const createdLogin=await req(prefix+'/password/login','POST',{email:createdEmail,password:createdPassword,captcha:'l-created-account'});assert.equal(createdLogin.status,200);
 const createdCookie=getCookie(createdLogin,'site_session');
 assert.equal((await (await req(prefix+'/account','GET',undefined,createdCookie)).json()).account.id,reverseAccount.id);
 assert.equal((await (await req('/api/owner/orders','GET',undefined,createdCookie)).json()).orders[0].id,reverseOrder);
 // A different Google account can also create a credential with its own proof.
 async function seedGoogle(subject,email,cookieChar){
  const raw=cookieChar.repeat(64),hash=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(raw))).toString('hex');
  sql.prepare('INSERT INTO owner_customer_accounts(id,name,email,email_verified,created_at) VALUES(?,?,?,1,?)').run(subject,'Google Test',email,t);
  sql.prepare("INSERT INTO owner_customer_identities(subject,account_id,provider,email) VALUES(?,?,'google',?)").run(subject,subject,email);
  sql.prepare('INSERT INTO owner_site_sessions(token_hash,google_sub,profile,expires_at) VALUES(?,?,?,?)').run(hash,subject,JSON.stringify({provider:'google',email,name:'Google Test',isAdmin:false}),t+3600);
  return 'site_session='+raw;
 }
 const directEmail='direct-google@example.com',directCookie=await seedGoogle('g-direct',directEmail,'b'),directProof=await linkedGoogleProof(directCookie,'g-direct',directEmail);
 const googleDirect=await req(prefix+'/account/create-password','POST',{...directProof,password:createdPassword,confirm:createdPassword},directCookie);
 assert.equal(googleDirect.status,200,await googleDirect.clone().text());assert.equal((await googleDirect.json()).account.id,'g-direct');
 // An established manual email cannot be overwritten, even with a verified Google proof.
 const conflictCookie=await seedGoogle('g-conflict',createdEmail,'c'),conflictPasswordProof=await linkedGoogleProof(conflictCookie,'g-conflict',createdEmail);
 assert.equal((await req(prefix+'/account/create-password','POST',{...conflictPasswordProof,password:'another-password',confirm:'another-password'},conflictCookie)).status,409);
 assert.equal((await (await req(prefix+'/account','GET',undefined,conflictCookie)).json()).account.identities.length,1);
 assert.equal((await req(prefix+'/password/login','POST',{email:createdEmail,password:createdPassword,captcha:'l-created-still-valid'})).status,200);
 // Third identity: same authenticated Microsoft session plus the already-linked Google
 // proof and the existing manual credentials. Fail closed on a different Google identity.
 const manualEmail='manual-third@example.com',manualPassword='synthetic-manual-pass';
 const manualSignup=await req(prefix+'/password/signup','POST',{name:'Manual User',email:manualEmail,emailConfirm:manualEmail,password:manualPassword,confirm:manualPassword,captcha:'s-third-identity'});
 assert.equal(manualSignup.status,200,await manualSignup.clone().text());
 const manualSubject='manual:'+sql.prepare('SELECT id FROM owner_site_accounts WHERE email=?').get(manualEmail).id;
 sql.prepare('INSERT INTO owner_orders(id,data) VALUES(?,?)').run('ORD-00000000-0000-0000-0000-000000000002',JSON.stringify({id:'ORD-00000000-0000-0000-0000-000000000002',items:[],user:{provider:'manual',email:manualEmail},status:'pending'}));
 sql.prepare('INSERT INTO owner_order_identity(order_id,google_sub,created_at) VALUES(?,?,?)').run('ORD-00000000-0000-0000-0000-000000000002',manualSubject,t);
 const wrongGoogle=await linkedGoogleProof(newMs,'new-google','new-google@example.com');
 const rejected=await req(prefix+'/account/link','POST',{...wrongGoogle,email:manualEmail,password:manualPassword},newMs);assert.equal(rejected.status,403);assert.match((await rejected.json()).error,/Google já vinculada/);
 assert.equal(sql.prepare('SELECT account_id FROM owner_customer_identities WHERE subject=?').get(manualSubject).account_id,manualSubject);
 const wrongPassword=await linkedGoogleProof(newMs,'g');
 assert.equal((await req(prefix+'/account/link','POST',{...wrongPassword,email:manualEmail,password:'wrong'},newMs)).status,403);
 assert.equal((await req(prefix+'/account/link','POST',{...wrongPassword,email:manualEmail,password:manualPassword},newMs)).status,403,'replayed Google proof');
 const validProof=await linkedGoogleProof(newMs,'g');
 const third=await req(prefix+'/account/link','POST',{...validProof,email:manualEmail,password:manualPassword},newMs);assert.equal(third.status,200,await third.clone().text());const thirdAccount=(await third.json()).account;
 assert.equal(thirdAccount.id,'g');assert.deepEqual(thirdAccount.identities.map(i=>i.provider).sort(),['google','manual','microsoft']);
 assert.equal((await (await req('/api/owner/orders','GET',undefined,newMs)).json()).orders.length,2);
 assert.equal((await (await req(prefix+'/session','GET',undefined,newMs)).json()).user.isAdmin,false);
 const manualLogin=await req(prefix+'/password/login','POST',{email:manualEmail,password:manualPassword,captcha:'l-third-identity'});
 assert.equal(manualLogin.status,200);const manualCookie=getCookie(manualLogin,'site_session');
 assert.equal((await (await req('/api/owner/orders','GET',undefined,manualCookie)).json()).orders.length,2);
 sql.prepare("UPDATE owner_customer_accounts SET blocked=1 WHERE id='g'").run();
 subject='ms-identity';const blocked=await start(),blockedRes=await req(blocked.path,'GET',undefined,blocked.cookie);assert.match(blockedRes.headers.get('Location'),/result=error/);
 console.log('PASS: migration, state/nonce/PKCE, JWT issuer/audience/signature/time, replay, isolation, explicit link, shared orders, duplicate provider, blocked accounts, Microsoft-to-linked-Google-plus-manual proof and retained orders, direct password creation without duplicate customer and conflict rejection.');
}finally{globalThis.fetch=actualFetch;}
