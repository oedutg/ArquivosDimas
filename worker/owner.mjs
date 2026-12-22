// Independent administration API; no requests to the original archive.
const PREFIX = '/api/owner';
const TTL = 8 * 60 * 60;
const json = (body, status = 200, headers = {}) => Response.json(body, {status, headers: {'Cache-Control':'no-store','X-Content-Type-Options':'nosniff', ...headers}});
const error = (message, status) => json({error:message}, status);
const now = () => Math.floor(Date.now()/1000);
const cookie = (name, value, age) => name+'='+value+'; Path=/api/owner; Secure; HttpOnly; SameSite=Strict; Max-Age='+age;
const getCookie = (r, name) => (r.headers.get('Cookie') || '').split(';').map(s=>s.trim()).find(s=>s.startsWith(name+'='))?.slice(name.length+1) || '';
const random = () => Array.from(crypto.getRandomValues(new Uint8Array(32)), b=>b.toString(16).padStart(2,'0')).join('');
const digest = async value => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))),b=>b.toString(16).padStart(2,'0')).join('');
const decode = s => Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')+'='.repeat((4-s.length%4)%4)), c=>c.charCodeAt(0));
const parse = s => JSON.parse(new TextDecoder().decode(decode(s)));
const allow = env => String(env.ADMIN_EMAILS || '').split(',').map(s=>s.trim().toLowerCase()).filter(Boolean);
let keys = null, keyExpiry = 0;
async function googleClaims(token, env, nonce) {
  if(typeof token!=='string' || token.length>12000) throw new Error('Invalid token');
  const parts=token.split('.');
  if(parts.length!==3 || !nonce) throw new Error('Invalid token');
  const h=parse(parts[0]), p=parse(parts[1]);
  if(h.alg!=='RS256' || typeof h.kid!=='string' || !['https://accounts.google.com','accounts.google.com'].includes(p.iss)
    || p.aud!==env.GOOGLE_CLIENT_ID || !Number.isFinite(p.exp) || p.exp<=now()
    || !Number.isFinite(p.iat) || p.iat>now()+60 || p.nonce!==nonce
    || p.email_verified!==true || typeof p.email!=='string' || typeof p.sub!=='string') throw new Error('Invalid claims');
  if(!keys || keyExpiry<now() || !keys.some(k=>k.kid===h.kid)){
    const res=await fetch('https://www.googleapis.com/oauth2/v3/certs',{redirect:'error'});
    if(!res.ok) throw new Error('Google keys unavailable');
    keys=(await res.json()).keys;
    keyExpiry=now()+Math.min(3600, Number(res.headers.get('cache-control')?.match(/max-age=(\d+)/)?.[1] || 300));
  }
  const jwk=keys.find(k=>k.kid===h.kid && k.kty==='RSA' && (!k.alg || k.alg==='RS256'));
  if(!jwk) throw new Error('Signing key not found');
  const key=await crypto.subtle.importKey('jwk',jwk,{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['verify']);
  if(!await crypto.subtle.verify('RSASSA-PKCS1-v1_5',key,decode(parts[2]),new TextEncoder().encode(parts[0]+'.'+parts[1]))) throw new Error('Invalid signature');
  return p;
}
async function body(r){
  if(!r.headers.get('Content-Type')?.startsWith('application/json')) throw new Error('JSON required');
  const reader=r.body?.getReader(); if(!reader) throw new Error('Body required');
  let length=0, chunks=[];
  try { while(true){const {done,value}=await reader.read();if(done)break;length+=value.length;if(length>20000){await reader.cancel();throw new Error('Body too large');}chunks.push(value);} }
  finally{reader.releaseLock();}
  const bytes=new Uint8Array(length);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
  return JSON.parse(new TextDecoder().decode(bytes));
}
async function currentSession(r,env){
  const token=getCookie(r,'owner_session');
  if(!/^[0-9a-f]{64}$/.test(token)) return null;
  const row=await env.DB.prepare('SELECT email,expires_at FROM owner_sessions WHERE token_hash=? AND expires_at>?').bind(await digest(token),now()).first();
  return row && allow(env).includes(row.email) ? row:null;
}
function eventData(data){
  const str=(v,max)=>typeof v==='string'?v.trim().slice(0,max):'';
  const title=str(data.title,180), sport=str(data.sport,60), competition=str(data.competition,120), event_date=str(data.event_date,10), media_url=str(data.media_url,1500), notes=str(data.notes,2000);
  if(!title || !sport || !/^\d{4}-\d{2}-\d{2}$/.test(event_date))throw new Error('Título, esporte e data são obrigatórios.');
  const date=new Date(event_date+'T00:00:00Z');if(!Number.isFinite(date.getTime())||date.toISOString().slice(0,10)!==event_date)throw new Error('Data inválida.');
  if(media_url){const u=new URL(media_url);if(u.protocol!=='https:'||u.username||u.password)throw new Error('Use um link HTTPS válido.');}
  return [title,sport,competition,event_date,media_url,notes,now()];
}
export default {async fetch(request,env){
  const u=new URL(request.url), path=u.pathname, method=request.method;
  if(!path.startsWith(PREFIX+'/'))return env.ASSETS?env.ASSETS.fetch(request):new Response('Not found',{status:404});
  if(!['GET','POST','PUT','DELETE'].includes(method))return error('Método não permitido.',405);
  if(method!=='GET' && request.headers.get('Origin')!==u.origin)return error('Origem não autorizada.',403);
  if(!env.DB || !env.GOOGLE_CLIENT_ID || !allow(env).length)return error('Administração ainda não configurada.',503);
  try{
    if(path===PREFIX+'/config' && method==='GET'){
      const nonce=random();
      return json({clientId:env.GOOGLE_CLIENT_ID,nonce},200,{'Set-Cookie':cookie('owner_nonce',nonce,600)});
    }
    if(path===PREFIX+'/login' && method==='POST'){
      let claims;
      const nonce=getCookie(request,'owner_nonce');
      try{claims=await googleClaims((await body(request)).credential,env,nonce);}catch{return error('Credencial Google inválida ou expirada.',401);}
      const email=claims.email.toLowerCase();
      if(!allow(env).includes(email))return error('Conta sem permissão administrativa.',403);
      const token=random(), expiry=now()+TTL;
      await env.DB.batch([
        env.DB.prepare('DELETE FROM owner_sessions WHERE expires_at<=?').bind(now()),
        env.DB.prepare('INSERT INTO owner_sessions(token_hash,email,expires_at) VALUES(?,?,?)').bind(await digest(token),email,expiry)
      ]);
      const headers=new Headers({'Cache-Control':'no-store','Content-Type':'application/json','X-Content-Type-Options':'nosniff'});
      headers.append('Set-Cookie',cookie('owner_session',token,TTL));headers.append('Set-Cookie',cookie('owner_nonce','',0));
      return new Response(JSON.stringify({email}),{headers});
    }
    const session=await currentSession(request,env);
    if(!session)return error('Faça login para continuar.',401);
    if(path===PREFIX+'/session' && method==='GET')return json({email:session.email});
    if(path===PREFIX+'/logout' && method==='POST'){
      await env.DB.prepare('DELETE FROM owner_sessions WHERE token_hash=?').bind(await digest(getCookie(request,'owner_session'))).run();
      return json({ok:true},200,{'Set-Cookie':cookie('owner_session','',0)});
    }
    if(path===PREFIX+'/events' && method==='GET'){
      const result=await env.DB.prepare('SELECT * FROM owner_events ORDER BY event_date DESC,updated_at DESC LIMIT 500').all();
      return json({events:result.results});
    }
    if(path===PREFIX+'/events' && method==='POST'){
      let values;try{values=eventData(await body(request));}catch{return error('Confira título, esporte, data e link HTTPS.',400);}
      const id=crypto.randomUUID();
      await env.DB.prepare('INSERT INTO owner_events(id,title,sport,competition,event_date,media_url,notes,updated_at) VALUES(?,?,?,?,?,?,?,?)').bind(id,...values).run();
      return json({id},201);
    }
    const match=path.match(/^\/api\/owner\/events\/([a-f0-9-]{36})$/);
    if(match && method==='PUT'){
      let values;try{values=eventData(await body(request));}catch{return error('Confira os campos do evento.',400);}
      const res=await env.DB.prepare('UPDATE owner_events SET title=?,sport=?,competition=?,event_date=?,media_url=?,notes=?,updated_at=? WHERE id=?').bind(...values,match[1]).run();
      return res.meta.changes?json({ok:true}):error('Evento não encontrado.',404);
    }
    if(match && method==='DELETE'){
      const res=await env.DB.prepare('DELETE FROM owner_events WHERE id=?').bind(match[1]).run();
      return res.meta.changes?json({ok:true}):error('Evento não encontrado.',404);
    }
    return error('Rota não encontrada.',404);
  }catch(e){console.error('Owner API failure', e?.name||'Error');return error('Não foi possível concluir a operação.',500);}
}};
