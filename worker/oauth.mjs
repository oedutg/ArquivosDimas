// Additional OAuth providers for public customer sessions. Google/admin authentication is separate.
const PREFIX='/api/owner/site/oauth', ORIGIN='https://arquivosdimas.ribeiroarthurdimas.workers.dev';
const now=()=>Math.floor(Date.now()/1000),ttl=600;
const enc=new TextEncoder(), dec=new TextDecoder();
const b64=v=>btoa(String.fromCharCode(...new Uint8Array(v))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const un64=v=>Uint8Array.from(atob(v.replace(/-/g,'+').replace(/_/g,'/')+'='.repeat((4-v.length%4)%4)),c=>c.charCodeAt(0));
const hash=async v=>b64(await crypto.subtle.digest('SHA-256',enc.encode(v)));
const rnd=()=>b64(crypto.getRandomValues(new Uint8Array(32)));
const fail=(msg,status=400)=>Response.json({error:msg},{status,headers:{'Cache-Control':'no-store'}});
const available=env=>({microsoft:!!(env.MICROSOFT_CLIENT_ID&&env.MICROSOFT_CLIENT_SECRET),apple:!!(env.APPLE_CLIENT_ID&&env.APPLE_TEAM_ID&&env.APPLE_KEY_ID&&env.APPLE_PRIVATE_KEY)});
export const providerConfig=available;
const paths=new Set(['/','/index.html','/my-requests.html','/request-detail.html','/collection.html','/detail.html','/match.html','/event.html','/teams.html','/competitions.html','/commentators.html','/watch.html','/changelog.html','/storage.html','/about.html']);
function returnTo(v){try{const u=new URL(v||'/my-requests.html',ORIGIN);return u.origin===ORIGIN&&paths.has(u.pathname)?u.pathname+u.search+u.hash:'/my-requests.html';}catch{return '/my-requests.html';}}
const cookieName=p=>'__Host-sa-oauth-'+p;
const cookie=(p,v,age)=>cookieName(p)+'='+v+'; Path=/; Secure; HttpOnly; SameSite=None; Max-Age='+age;
const getCookie=(r,p)=>(r.headers.get('Cookie')||'').split(';').map(v=>v.trim()).find(v=>v.startsWith(cookieName(p)+'='))?.slice(cookieName(p).length+1)||'';
const config=(p,env)=>p==='microsoft'?{client:env.MICROSOFT_CLIENT_ID,auth:'https://login.microsoftonline.com/common/oauth2/v2.0/authorize',token:'https://login.microsoftonline.com/common/oauth2/v2.0/token',keys:'https://login.microsoftonline.com/common/discovery/v2.0/keys'}:{client:env.APPLE_CLIENT_ID,auth:'https://appleid.apple.com/auth/authorize',token:'https://appleid.apple.com/auth/token',keys:'https://appleid.apple.com/auth/keys'};
async function appleSecret(env){const header=b64(enc.encode(JSON.stringify({alg:'ES256',kid:env.APPLE_KEY_ID}))), payload=b64(enc.encode(JSON.stringify({iss:env.APPLE_TEAM_ID,iat:now(),exp:now()+300,aud:'https://appleid.apple.com',sub:env.APPLE_CLIENT_ID}))), unsigned=header+'.'+payload;
 const pem=String(env.APPLE_PRIVATE_KEY).replace(/\\n/g,'\n').replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g,'');
 const key=await crypto.subtle.importKey('pkcs8',Uint8Array.from(atob(pem),c=>c.charCodeAt(0)),{name:'ECDSA',namedCurve:'P-256'},false,['sign']);
 return unsigned+'.'+b64(await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},key,enc.encode(unsigned)));
}
async function claims(token,p,cfg,nonce){
 if(typeof token!=='string'||token.length>16000)throw Error('token');
 const parts=token.split('.');if(parts.length!==3||parts.some(v=>! /^[A-Za-z0-9_-]+$/.test(v)))throw Error('token');
 const h=JSON.parse(dec.decode(un64(parts[0]))), c=JSON.parse(dec.decode(un64(parts[1])));
 if(h.alg!=='RS256'||typeof h.kid!=='string'||c.aud!==cfg.client||c.nonce!==nonce||typeof c.sub!=='string'||!c.sub||c.sub.length>255||!Number.isFinite(c.exp)||c.exp<=now()||!Number.isFinite(c.iat)||c.iat>now()+60||(c.nbf!=null&&(!Number.isFinite(c.nbf)||c.nbf>now()+60)))throw Error('claims');
 let issuer='https://appleid.apple.com';
 if(p==='microsoft'){if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(c.tid||''))throw Error('tenant');issuer='https://login.microsoftonline.com/'+c.tid+'/v2.0';}
 if(c.iss!==issuer)throw Error('issuer');
 const kr=await fetch(cfg.keys,{headers:{Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(10000)});if(!kr.ok)throw Error('keys');
 const keys=(await kr.json()).keys;
 const jwk=keys?.find(k=>k.kid===h.kid&&k.kty==='RSA'&&(!k.alg||k.alg==='RS256')&&(!k.use||k.use==='sig')&&(p!=='microsoft'||typeof k.issuer==='string'&&k.issuer.replace('{tenantid}',c.tid)===issuer));if(!jwk)throw Error('key');
 const key=await crypto.subtle.importKey('jwk',{kty:'RSA',n:jwk.n,e:jwk.e,alg:'RS256',ext:true},{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['verify']);
 if(!await crypto.subtle.verify('RSASSA-PKCS1-v1_5',key,un64(parts[2]),enc.encode(parts[0]+'.'+parts[1])))throw Error('signature');
 const email=String(c.email|| (p==='microsoft'?c.preferred_username:'')||'').trim().toLowerCase();
 if(email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))throw Error('email');
 if(p==='apple'&&c.email_verified!==true&&c.email_verified!=='true')throw Error('email');
 return {sub:p+':'+(p==='microsoft'?c.tid+':':'')+c.sub,user:{email,name:typeof c.name==='string'?c.name.trim().slice(0,120)||email:email,picture:'',provider:p,isAdmin:false}};
}
function result(p,dest,session=null){
 const nonce=rnd(),safe=v=>JSON.stringify(v).replace(/</g,'\\u003c').replace(/>/g,'\\u003e').replace(/&/g,'\\u0026');
 const script=session?'try{localStorage.setItem("sa_site_profile_v1",JSON.stringify('+safe(session.data)+'))}catch{};location.replace('+safe(dest)+');':'location.replace('+safe(dest)+');';
 const headers=new Headers({'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; script-src 'nonce-"+nonce+"'; base-uri 'none'; frame-ancestors 'none'"});
 headers.append('Set-Cookie',cookie(p,'',0));if(session)headers.append('Set-Cookie',session.cookie);
 return new Response('<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>Login</title><p>Finalizando autenticação…</p><script nonce="'+nonce+'">'+script+'</script></html>',{headers});
}
export async function oauthRoutes(r,env,path,method,createSession){
 const m=path.match(/^\/api\/owner\/site\/oauth\/(microsoft|apple)\/(start|callback)$/);if(!m)return null;
 const [,p,phase]=m,u=new URL(r.url);if(u.origin!==ORIGIN)return fail('Domínio de autenticação inválido.',403);
 if(!available(env)[p])return fail('Esta opção de login ainda não está configurada.',503);
 const cfg=config(p,env),redirect=ORIGIN+PREFIX+'/'+p+'/callback';
 if(phase==='start'){
  if(method!=='GET')return fail('Método inválido.',405);
  const dest=returnTo(u.searchParams.get('return')),secret=rnd(),packed=b64(enc.encode(dest)),state=await hash('state:'+p+':'+secret+':'+packed),nonce=await hash('nonce:'+p+':'+secret);
  await env.DB.batch([env.DB.prepare('DELETE FROM owner_login_challenges WHERE expires_at<=?').bind(now()),env.DB.prepare('INSERT INTO owner_login_challenges(nonce_hash,expires_at) VALUES(?,?)').bind(await hash('oauth:'+state),now()+ttl)]);
  const query=new URLSearchParams({client_id:cfg.client,redirect_uri:redirect,response_type:'code',scope:p==='apple'?'email name':'openid email profile',state,nonce,response_mode:p==='apple'?'form_post':'query'});
  if(p==='microsoft'){query.set('code_challenge',await hash(secret));query.set('code_challenge_method','S256');}
  return new Response(null,{status:302,headers:{Location:cfg.auth+'?'+query,'Set-Cookie':cookie(p,secret+'.'+packed,ttl),'Cache-Control':'no-store','Referrer-Policy':'no-referrer'}});
 }
 if(method!==(p==='apple'?'POST':'GET'))return fail('Método inválido.',405);
 let dest='/my-requests.html';
 try{
  const [secret,packed,extra]=getCookie(r,p).split('.');if(extra||! /^[A-Za-z0-9_-]{43}$/.test(secret||'')||!packed||packed.length>5000)throw Error('state');
  dest=returnTo(dec.decode(un64(packed)));
  let q=u.searchParams;
  if(p==='apple'){if(!r.headers.get('Content-Type')?.startsWith('application/x-www-form-urlencoded'))throw Error('form');const reader=r.body?.getReader();if(!reader)throw Error('form');let chunks=[],size=0;try{while(true){const x=await reader.read();if(x.done)break;size+=x.value.length;if(size>20000){await reader.cancel();throw Error('size');}chunks.push(x.value);}}finally{reader.releaseLock();}q=new URLSearchParams(await new Blob(chunks).text());}
  const state=await hash('state:'+p+':'+secret+':'+packed);if(q.get('state')!==state)throw Error('state');
  const used=await env.DB.prepare('DELETE FROM owner_login_challenges WHERE nonce_hash=? AND expires_at>?').bind(await hash('oauth:'+state),now()).run();if(!used.meta.changes)throw Error('state');
  const code=q.get('code');if(q.has('error')||!code||code.length>4000)throw Error('code');
  const params=new URLSearchParams({client_id:cfg.client,client_secret:p==='apple'?await appleSecret(env):env.MICROSOFT_CLIENT_SECRET,code,redirect_uri:redirect,grant_type:'authorization_code'});
  if(p==='microsoft')params.set('code_verifier',secret);
  const tokens=await fetch(cfg.token,{method:'POST',body:params,headers:{'Content-Type':'application/x-www-form-urlencoded'},redirect:'error',signal:AbortSignal.timeout(15000)});if(!tokens.ok)throw Error('exchange');
  const profile=await claims((await tokens.json()).id_token,p,cfg,await hash('nonce:'+p+':'+secret));
  return result(p,dest,await createSession(profile));
 }catch{const target=new URL(dest,ORIGIN);target.searchParams.set('oauth_error','1');return result(p,target.pathname+target.search+target.hash);}
}
