// Separate visitor identities. Never grant administrative privileges from a supplied email.
const HOSTS=['arquivosdimas.ribeiroarthurdimas.workers.dev','arquivos.arthurdimas.com.br','arthurdimas.com.br'];
const SITEKEY='0x4AAAAAAG9HT0F8aUfffn7P';
const enc=new TextEncoder(), now=()=>Math.floor(Date.now()/1000);
const hex=v=>Array.from(new Uint8Array(v),b=>b.toString(16).padStart(2,'0')).join('');
const bytes=v=>Uint8Array.from(v.match(/../g)||[],x=>parseInt(x,16));
const random=()=>hex(crypto.getRandomValues(new Uint8Array(32)));
const digest=async v=>hex(await crypto.subtle.digest('SHA-256',enc.encode(v)));
const fail=(error,status=400)=>Response.json({error},{status,headers:{'Cache-Control':'no-store'}});
export function manualConfig(env){return {manual:!!(env.TURNSTILE_SECRET&&/^[0-9a-f]{64}$/.test(env.PASSWORD_PEPPER||'')),sitekey:SITEKEY};}
async function keyed(env,value){const key=await crypto.subtle.importKey('raw',bytes(env.PASSWORD_PEPPER),{name:'HMAC',hash:'SHA-256'},false,['sign']);return new Uint8Array(await crypto.subtle.sign('HMAC',key,enc.encode(value)));}
async function passwordHash(env,password,salt){
 // Version 1: HMAC pepper in Worker secret + unique 256-bit salt + PBKDF2-SHA256 (Workers maximum 100k).
 const material=await keyed(env,'password:v1:'+password);
 const key=await crypto.subtle.importKey('raw',material,'PBKDF2',false,['deriveBits']);
 return hex(await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:bytes(salt),iterations:100000},key,256));
}
function equal(a,b){if(typeof a!=='string'||typeof b!=='string'||a.length!==64||b.length!==64)return false;let diff=0;for(let i=0;i<64;i++)diff|=a.charCodeAt(i)^b.charCodeAt(i);return diff===0;}
async function limit(db,key,max,window=900){
 const t=now();const r=await db.prepare('INSERT INTO owner_auth_limits(key,hits,expires_at) VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET hits=CASE WHEN expires_at<=? THEN 1 ELSE hits+1 END,expires_at=CASE WHEN expires_at<=? THEN excluded.expires_at ELSE expires_at END WHERE expires_at<=? OR hits<?').bind(key,t+window,t,t,t,max).run();return !!r.meta.changes;
}
async function captcha(r,env,token,action){
 if(typeof token!=='string'||!token||token.length>2048)return 'token';
 if(!HOSTS.includes(new URL(r.url).hostname))return 'host';
 const q=new URLSearchParams({secret:env.TURNSTILE_SECRET.trim(),response:token,idempotency_key:crypto.randomUUID()});
 let v;
 try{
  const res=await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:q,redirect:'manual',signal:AbortSignal.timeout(10000)});
  if(!res.ok){console.warn('turnstile HTTP status:',res.status);return 'network';}v=await res.json();
 }catch(e){console.warn('turnstile fetch failed:',e?.name==='AbortError'||e?.name==='TimeoutError'?'timeout':e?.name==='TypeError'?'type-error':'other');return 'network';}
 if(v.success!==true){
  const codes=Array.isArray(v['error-codes'])?v['error-codes']:[];
  if(codes.some(c=>c==='invalid-input-secret'||c==='missing-input-secret'))return 'config';
  if(codes.includes('internal-error'))return 'network';
  if(codes.includes('timeout-or-duplicate'))return 'expired';
  return 'token';
 }
 if(!HOSTS.includes(v.hostname))return 'host';
 if(v.action!==action)return 'action';
 try{
  const used=await env.DB.prepare('INSERT OR IGNORE INTO owner_login_challenges(nonce_hash,expires_at) VALUES(?,?)').bind(await digest('captcha:'+token),now()+600).run();
  return used.meta.changes?null:'expired';
 }catch{return 'storage';}
}
const captchaErrors={token:'CAPTCHA recusado. Aguarde uma nova verificação e tente novamente.',expired:'CAPTCHA expirado ou já utilizado. Aguarde uma nova verificação.',config:'CAPTCHA indisponível: configuração do servidor. Avise o administrador.',host:'CAPTCHA não autorizado para este endereço.',action:'CAPTCHA não corresponde à operação. Recarregue a página.',network:'Não foi possível consultar o CAPTCHA. Tente novamente.',storage:'Não foi possível registrar a verificação. Tente novamente.'};
export async function verifyManual(r,env,email,password){
 if(!manualConfig(env).manual||typeof email!=='string'||typeof password!=='string'||email.length>254||enc.encode(password).length>512)return null;
 email=email.trim().toLowerCase();
 const db=env.DB,ip=r.headers.get('CF-Connecting-IP')||'unknown';
 if(!await limit(db,hex(await keyed(env,'proof:ip:'+ip)),30)||!await limit(db,hex(await keyed(env,'proof:email:'+email)),10))return null;
 const row=await db.prepare('SELECT id,email,name,salt,password_hash,hash_version FROM owner_site_accounts WHERE email=? COLLATE NOCASE').bind(email).first();
 const actual=await passwordHash(env,password,row?.salt||'0'.repeat(64));
 return row&&row.hash_version===1&&equal(actual,row.password_hash)?row:null;
}
// Add a password credential to an existing customer only after its linked Google
// subject has been freshly verified by customerRoutes. Never create a second customer.
export async function createManualLoginForCustomer(r,env,{accountId,googleSubject,email,password,confirm}){
 const failure=(error,status)=>({error,status});
 if(!manualConfig(env).manual)return failure('Login por senha ainda indisponível.',503);
 if(typeof email!=='string'||email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||typeof password!=='string'||password.length<8||password.length>128||enc.encode(password).length>512||password!==confirm)return failure('Confirme uma senha de 8 a 128 caracteres.',400);
 const db=env.DB,ip=r.headers.get('CF-Connecting-IP')||'unknown';
 if(!await limit(db,hex(await keyed(env,'create-password:ip:'+ip)),30)||!await limit(db,hex(await keyed(env,'create-password:account:'+accountId)),10))return failure('Muitas tentativas. Aguarde alguns minutos.',429);
 if(await db.prepare("SELECT subject FROM owner_customer_identities WHERE account_id=? AND provider='manual'").bind(accountId).first())return failure('Esta conta já tem acesso por senha.',409);
 if(await db.prepare('SELECT id FROM owner_site_accounts WHERE email=? COLLATE NOCASE').bind(email).first())return failure('Já existe um acesso por senha para este e-mail. Escolha Vincular conta existente.',409);
 const salt=random(),hash=await passwordHash(env,password,salt),manualId=crypto.randomUUID();
 try{
  const result=await db.batch([
   db.prepare("INSERT INTO owner_site_accounts(id,email,name,salt,password_hash,hash_version,created_at) SELECT ?,?,a.name,?,?,1,? FROM owner_customer_accounts a JOIN owner_customer_identities g ON g.account_id=a.id WHERE a.id=? AND a.blocked=0 AND a.email_verified=1 AND a.email=? COLLATE NOCASE AND g.provider='google' AND g.subject=? AND NOT EXISTS(SELECT 1 FROM owner_customer_identities m WHERE m.account_id=a.id AND m.provider='manual')").bind(manualId,email,salt,hash,now(),accountId,email,googleSubject),
   db.prepare("INSERT INTO owner_customer_identities(subject,account_id,provider,email) SELECT ?,?,'manual',email FROM owner_site_accounts WHERE id=?").bind('manual:'+manualId,accountId,manualId)
  ]);
  if(result[0].meta.changes!==1||result[1].meta.changes!==1)return failure('Conta indisponível ou e-mail alterado. Confirme seu e-mail novamente.',409);
  return {ok:true};
 }catch{return failure('Não foi possível criar a senha. Se já existe um acesso, escolha Vincular conta existente.',409);}
}
export async function changeManualPassword(r,env,email,current,password,confirm,subject){
 if(typeof password!=='string'||password.length<8||password.length>128||enc.encode(password).length>512||password!==confirm)return false;
 const row=await verifyManual(r,env,email,current);if(!row||'manual:'+row.id!==subject)return false;
 const salt=random(),hash=await passwordHash(env,password,salt);
 const result=await env.DB.prepare('UPDATE owner_site_accounts SET salt=?,password_hash=? WHERE id=? AND password_hash=?').bind(salt,hash,row.id,row.password_hash).run();
 return !!result.meta.changes;
}
export async function manualRoutes(r,env,path,method,readBody,createSession){
 const action=path==='/api/owner/site/password/signup'?'signup':path==='/api/owner/site/password/login'?'login':null;
 if(!action)return null;
 if(method!=='POST')return fail('Método inválido.',405);
 if(!manualConfig(env).manual)return fail('Login por senha ainda indisponível.',503);
 let data;try{data=await readBody(r);}catch{return fail('Solicitação inválida.');}
 const email=typeof data?.email==='string'?data.email.trim().toLowerCase():'', password=data?.password, name=typeof data?.name==='string'?data.name.trim():'';
 if(email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||typeof password!=='string'||password.length<1||enc.encode(password).length>512)return fail('Informe um e-mail e uma senha válidos.');
 if(action==='signup'&&(password.length<8||password.length>128||password!==data.confirm||!name||name.length>120))return fail('Informe seu nome e confirme uma senha de 8 a 128 caracteres.');
 let details={};
 if(action==='signup'){
  if(typeof data.emailConfirm!=='string'||data.emailConfirm.trim().toLowerCase()!==email)return fail('Confirme o e-mail informado.');
  for(const [key,max] of Object.entries({phone:40,telegram:100,country:80})){
   if(data[key]!==undefined&&(typeof data[key]!=='string'||data[key].trim().length>max||/[\u0000-\u001f\u007f]/.test(data[key])))return fail('Dados de perfil inválidos.');
   details[key]=data[key]?.trim()||'';
  }
 }
 const db=env.DB,ip=r.headers.get('CF-Connecting-IP')||'unknown';
 const ipKey=hex(await keyed(env,'rate:ip:'+ip)),emailKey=hex(await keyed(env,'rate:email:'+email));
 if(!await limit(db,ipKey,30))return fail('Muitas tentativas. Aguarde alguns minutos.',429);
 const reason=await captcha(r,env,data.captcha,action);
 if(reason){console.warn('turnstile verification:',reason);return fail(captchaErrors[reason],['config','network','storage'].includes(reason)?503:403);}
 if(!await limit(db,emailKey,10))return fail('Muitas tentativas. Aguarde alguns minutos.',429);
 await db.batch([db.prepare('DELETE FROM owner_auth_limits WHERE expires_at<=?').bind(now()),db.prepare('DELETE FROM owner_login_challenges WHERE expires_at<=?').bind(now())]);
 let row=await db.prepare('SELECT id,email,name,salt,password_hash,hash_version FROM owner_site_accounts WHERE email=? COLLATE NOCASE').bind(email).first();
 if(action==='signup'){
  const salt=random(),password_hash=await passwordHash(env,password,salt),id=crypto.randomUUID();
  const created=await db.prepare('INSERT OR IGNORE INTO owner_site_accounts(id,email,name,salt,password_hash,hash_version,created_at) VALUES(?,?,?,?,?,1,?)').bind(id,email,name,salt,password_hash,now()).run();
  if(!created.meta.changes)return fail('Não foi possível cadastrar. Se já possui conta, entre com sua senha.',409);
  row={id,email,name};
 }else{
  const actual=await passwordHash(env,password,row?.salt||'0'.repeat(64));
  if(!row||row.hash_version!==1||!equal(actual,row.password_hash))return fail('E-mail ou senha inválidos. Se ainda não possui conta, selecione Criar uma conta.',401);
 }
 const session=await createSession({details,sub:'manual:'+row.id,user:{email:row.email,name:row.name,picture:'',provider:'manual',isAdmin:false,emailVerified:false}});
 if(!session)return fail('Conta indisponível.',403);
 return Response.json(session.data,{headers:{'Cache-Control':'no-store','Set-Cookie':session.cookie}});
}
