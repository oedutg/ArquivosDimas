const base='/api/owner/site/microsoft', callback=base+'/callback';
const origin='https://arquivos.arthurdimas.com.br', authority='https://login.microsoftonline.com/common';
const uri=origin+callback, TTL=600, encoder=new TextEncoder();
const now=()=>Math.floor(Date.now()/1000);
const hex=b=>Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,'0')).join('');
const random=()=>hex(crypto.getRandomValues(new Uint8Array(32)));
const b64=b=>btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const decode=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
const hash=async s=>hex(await crypto.subtle.digest('SHA-256',encoder.encode(s)));
const read=s=>JSON.parse(new TextDecoder().decode(decode(s)));
const cookies=(r,name)=>(r.headers.get('Cookie')||'').split(';').map(s=>s.trim()).find(s=>s.startsWith(name+'='))?.slice(name.length+1)||'';
const cookie=(name,value,age)=>name+'='+value+'; Path='+base+'; Secure; HttpOnly; SameSite=Lax; Max-Age='+age;
const json=(data,status=200,headers={})=>Response.json(data,{status,headers:{'Cache-Control':'no-store','Referrer-Policy':'no-referrer',...headers}});
const fail=(error,status=400)=>json({error},status);
const redirect=(next,headers={})=>new Response(null,{status:303,headers:{Location:next,'Cache-Control':'no-store','Referrer-Policy':'no-referrer',...headers}});
export const microsoftAvailable=(env,requestOrigin=origin)=>requestOrigin===origin&&Boolean(env.MICROSOFT_CLIENT_ID&&env.MICROSOFT_CLIENT_SECRET);
export function safeReturn(value){
 if(typeof value!=='string'||value.length>600||!value.startsWith('/')||value.startsWith('//')||/[\\\u0000-\u001f]/.test(value))return '/account.html';
 const u=new URL(value,origin);
 if(u.origin!==origin||/^\/(api|admin|microsoft-return)(?:[./]|$)/i.test(u.pathname))return '/account.html';
 return u.pathname+u.search+u.hash;
}
async function key(env){return crypto.subtle.importKey('raw',encoder.encode(env.MICROSOFT_CLIENT_SECRET),{name:'HMAC',hash:'SHA-256'},false,['sign','verify']);}
async function seal(env,data){const p=b64(encoder.encode(JSON.stringify(data)));return p+'.'+b64(await crypto.subtle.sign('HMAC',await key(env),encoder.encode('dimas-microsoft-v1:'+p)));}
async function unseal(env,value,type){
 try{const [p,s,...extra]=value.split('.');if(!p||!s||extra.length||value.length>3500||!await crypto.subtle.verify('HMAC',await key(env),decode(s),encoder.encode('dimas-microsoft-v1:'+p)))return null;
 const d=read(p);return d.type===type&&d.exp>now()?d:null;}catch{return null;}
}
export async function validateMicrosoftToken(token,env,nonce,fetcher=fetch){
 if(typeof token!=='string'||token.length>16000)throw Error('token');
 const parts=token.split('.');if(parts.length!==3)throw Error('token');
 const [a,b,c]=parts,h=read(a),p=read(b),t=now();
 if(h.alg!=='RS256'||typeof h.kid!=='string'||p.ver!=='2.0'||!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(p.tid||''))throw Error('issuer');
 const issuer='https://login.microsoftonline.com/'+p.tid+'/v2.0';
 if(p.iss!==issuer||p.aud!==env.MICROSOFT_CLIENT_ID||p.nonce!==nonce||typeof p.sub!=='string'||!p.sub||p.sub.length>255||![p.exp,p.nbf,p.iat].every(Number.isFinite)||p.exp<=t||p.nbf>t+60||p.iat>t+60)throw Error('claims');
 const res=await fetcher(authority+'/discovery/v2.0/keys',{redirect:'manual',signal:AbortSignal.timeout(10000)});
 if(!res.ok)throw Error('keys');
 const jwks=await res.json(),jwk=jwks.keys?.find(k=>k.kid===h.kid&&k.kty==='RSA'&&(!k.use||k.use==='sig')&&(!k.alg||k.alg==='RS256')&&typeof k.issuer==='string'&&k.issuer.replace('{tenantid}',p.tid)===issuer);
 if(!jwk)throw Error('key');
 const pub=await crypto.subtle.importKey('jwk',jwk,{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['verify']);
 if(!await crypto.subtle.verify('RSASSA-PKCS1-v1_5',pub,decode(c),encoder.encode(a+'.'+b)))throw Error('signature');
 // Microsoft email/username is mutable and not proof of ownership of an email address.
 const email=[p.email,p.preferred_username].find(v=>typeof v==='string'&&v.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v));
 if(!email)throw Error('email');
 return {sub:'microsoft:'+await hash(p.iss+'|'+p.sub),user:{provider:'microsoft',email:email.toLowerCase(),name:typeof p.name==='string'?p.name.slice(0,120):email,picture:'',isAdmin:false,emailVerified:false}};
}
async function consume(db,state){const used=await db.prepare('DELETE FROM owner_login_challenges WHERE nonce_hash=? AND expires_at>?').bind(await hash('ms:'+state),now()).run();return !!used.meta.changes;}
const landing=(next,result)=>'/microsoft-return.html?'+new URLSearchParams({next:safeReturn(next),result});
export async function microsoftRoutes(r,env,path,method,ctx){
 if(!path.startsWith(base+'/'))return null;
 if(!microsoftAvailable(env,new URL(r.url).origin))return fail('Login Microsoft indisponível.',503);
 const db=env.DB;
 if(path===base+'/start'&&method==='POST'){
  const input=await ctx.body(r),mode=input.mode==='link'?'link':'login',s=mode==='link'?await ctx.session():null;
  if(mode==='link'&&!s)return fail('Faça login para vincular sua conta.',401);
  const state=random(),verifier=random(),nonce=random(),next=mode==='link'?'/account.html':safeReturn(input.next);
  await db.batch([db.prepare('DELETE FROM owner_login_challenges WHERE expires_at<=?').bind(now()),db.prepare('INSERT INTO owner_login_challenges(nonce_hash,expires_at) VALUES(?,?)').bind(await hash('ms:'+state),now()+TTL)]);
  const data={type:'start',state,verifier,nonce,mode,next,session:s?.tokenHash||'',account:s?.account.id||'',exp:now()+TTL};
  const url=authority+'/oauth2/v2.0/authorize?'+new URLSearchParams({client_id:env.MICROSOFT_CLIENT_ID,response_type:'code',redirect_uri:uri,response_mode:'query',scope:'openid profile email',state,nonce,code_challenge:b64(await crypto.subtle.digest('SHA-256',encoder.encode(verifier))),code_challenge_method:'S256',prompt:'select_account'});
  return json({url},200,{'Set-Cookie':cookie('ms_flow',await seal(env,data),TTL)});
 }
 if(path===callback&&method==='GET'){
  const d=await unseal(env,cookies(r,'ms_flow'),'start'),url=new URL(r.url),clear=cookie('ms_flow','',0);
  const bad=()=>redirect(landing(d?.next,'error'),{'Set-Cookie':clear});
  if(!d||url.searchParams.get('state')!==d.state||!await consume(db,d.state)||url.searchParams.has('error'))return bad();
  const code=url.searchParams.get('code');if(!code||code.length>6000)return bad();
  try{
   const response=await fetch(authority+'/oauth2/v2.0/token',{method:'POST',redirect:'manual',signal:AbortSignal.timeout(12000),headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:env.MICROSOFT_CLIENT_ID,client_secret:env.MICROSOFT_CLIENT_SECRET,grant_type:'authorization_code',redirect_uri:uri,code,code_verifier:d.verifier})});
   if(!response.ok)return bad();
   const identity=await validateMicrosoftToken((await response.json()).id_token,env,d.nonce);
   if(d.mode==='link'){
    const headers=new Headers({'Cache-Control':'no-store','Referrer-Policy':'no-referrer',Location:landing(d.next,'link')});
    headers.append('Set-Cookie',clear);
    const ticket=random();await db.prepare('INSERT INTO owner_login_challenges(nonce_hash,expires_at) VALUES(?,?)').bind(await hash('ms:'+ticket),now()+TTL).run();
    headers.append('Set-Cookie',cookie('ms_link',await seal(env,{type:'link',ticket,session:d.session,account:d.account,identity,exp:now()+TTL}),TTL));
    return new Response(null,{status:303,headers});
   }
   const session=await ctx.createSession(identity);if(!session)return bad();
   const headers=new Headers({Location:landing(d.next,'login'),'Cache-Control':'no-store','Referrer-Policy':'no-referrer'});
   headers.append('Set-Cookie',clear);headers.append('Set-Cookie',session.cookie);
   return new Response(null,{status:303,headers});
  }catch{return bad();}
 }
 if(path===base+'/finish'&&method==='POST'){
  const d=await unseal(env,cookies(r,'ms_link'),'link'),s=await ctx.session(),clear={'Set-Cookie':cookie('ms_link','',0)};
  if(!d||!s||s.tokenHash!==d.session||s.account.id!==d.account||!await consume(db,d.ticket))return json({error:'Vínculo expirado. Tente novamente.'},403,clear);
  const {sub,user}=d.identity;
  const existing=await db.prepare('SELECT account_id FROM owner_customer_identities WHERE subject=?').bind(sub).first();
  if(existing?.account_id===s.account.id)return json({ok:true},200,clear);
  // Only move a standalone Microsoft account after both accounts have been authenticated.
  // Never merge by email, never transfer Google/manual identities implicitly.
  try{
   if(existing){
    const moved=await db.batch([db.prepare("UPDATE owner_customer_identities SET account_id=? WHERE subject=? AND account_id=? AND provider='microsoft' AND EXISTS(SELECT 1 FROM owner_customer_accounts WHERE id=? AND blocked=0) AND EXISTS(SELECT 1 FROM owner_customer_accounts WHERE id=? AND blocked=0) AND (SELECT count(*) FROM owner_customer_identities WHERE account_id=?)=1").bind(s.account.id,sub,existing.account_id,s.account.id,existing.account_id,existing.account_id),
    db.prepare('DELETE FROM owner_site_sessions WHERE google_sub=? AND token_hash<>? AND EXISTS(SELECT 1 FROM owner_customer_identities WHERE subject=? AND account_id=?)').bind(sub,s.tokenHash,sub,s.account.id),
    db.prepare('DELETE FROM owner_customer_accounts WHERE id=? AND NOT EXISTS(SELECT 1 FROM owner_customer_identities WHERE account_id=?)').bind(existing.account_id,existing.account_id)]);
    if(!moved[0].meta.changes)return json({error:'Conta Microsoft já vinculada ou indisponível.'},409,clear);

   }else{
    const added=await db.prepare("INSERT INTO owner_customer_identities(subject,account_id,provider,email) SELECT ?,id,'microsoft',? FROM owner_customer_accounts WHERE id=? AND blocked=0").bind(sub,user.email,s.account.id).run();
    if(!added.meta.changes)return json({error:'Conta indisponível.'},403,clear);
   }

   return json({ok:true},200,clear);
  }catch{return json({error:'Conta Microsoft já vinculada ou indisponível.'},409,clear);}
 }
 return fail('Operação não encontrada.',404);
}
