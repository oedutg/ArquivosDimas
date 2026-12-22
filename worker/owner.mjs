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
const rsaAlgorithm = {name:'RSASSA-PKCS1-v1_5',hash:{name:'SHA-256'}};
async function googleKeys(kid) {
  if(keys && keyExpiry>now() && (!kid || keys.some(k=>k.kid===kid)))return keys;
  let res;
  try { res=await fetch('https://www.googleapis.com/oauth2/v3/certs',{headers:{Accept:'application/json'}}); }
  catch { throw new Error('rede_google'); }
  if(!res.ok)throw new Error('resposta_google');
  let data;
  try{data=await res.json();}catch{throw new Error('resposta_google');}
  const valid=Array.isArray(data?.keys)?data.keys.filter(k=>k && k.kty==='RSA' && typeof k.kid==='string' && typeof k.n==='string' && typeof k.e==='string' && (!k.alg||k.alg==='RS256') && (!k.use||k.use==='sig')):[];
  if(!valid.length)throw new Error('chaves');
  keys=valid;keyExpiry=now()+Math.min(3600,Number(res.headers.get('cache-control')?.match(/max-age=(\d+)/)?.[1]||300));
  return keys;
}
async function importGoogleKey(jwk){
  try{return await crypto.subtle.importKey('jwk',{kty:'RSA',n:jwk.n,e:jwk.e,alg:'RS256',ext:true},rsaAlgorithm,false,['verify']);}
  catch{throw new Error('importacao');}
}
async function googleClaims(token, env, nonce) {
  if(typeof token!=='string'||token.length>12000||!nonce)throw new Error('formato');
  const parts=token.split('.');
  if(parts.length!==3||parts.some(s=>!s||! /^[A-Za-z0-9_-]+$/.test(s)))throw new Error('formato');
  let h,p,signature;
  try{h=parse(parts[0]);p=parse(parts[1]);signature=decode(parts[2]);}catch{throw new Error('formato');}
  if(!h||!p||h.alg!=='RS256'||typeof h.kid!=='string'||!['https://accounts.google.com','accounts.google.com'].includes(p.iss))throw new Error('emissor');
  if(p.aud!==env.GOOGLE_CLIENT_ID)throw new Error('cliente');
  if(!Number.isFinite(p.exp)||p.exp<=now()||!Number.isFinite(p.iat)||p.iat>now()+60)throw new Error('validade');
  if(p.nonce!==nonce)throw new Error('desafio');
  if(p.email_verified!==true||typeof p.email!=='string'||typeof p.sub!=='string'||!p.sub)throw new Error('email');
  const jwk=(await googleKeys(h.kid)).find(k=>k.kid===h.kid);
  if(!jwk)throw new Error('chaves');
  const key=await importGoogleKey(jwk);
  let verified;
  try{verified=await crypto.subtle.verify('RSASSA-PKCS1-v1_5',key,signature,new TextEncoder().encode(parts[0]+'.'+parts[1]));}
  catch{throw new Error('verificacao');}
  if(!verified)throw new Error('assinatura');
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
const clean=(v,n)=>typeof v==='string'?v.trim().slice(0,n):'';
const safeLink=v=>{const value=clean(v,1500);if(!value)return '';try{if(value.startsWith('/')&&!value.startsWith('//'))return value;const u=new URL(value,'https://local.invalid/');if(u.protocol==='https:'&&!u.username&&!u.password)return value;}catch{}return '';};
function bannerStatus(b){return !b.enabled?'disabled':b.starts_at&&Date.parse(b.starts_at)>Date.now()?'scheduled':b.ends_at&&Date.parse(b.ends_at)<=Date.now()?'expired':'active';}
const bannerView=b=>({...b,status:bannerStatus(b),image_url:b.image_key?PREFIX+'/banners/image/'+b.image_key:''});
async function banners(env){const d=await env.DB.prepare('SELECT id,data,image_key FROM owner_banners').all();return d.results.map(r=>bannerView({...JSON.parse(r.data),id:r.id,image_key:r.image_key})).sort((a,b)=>a.sort_order-b.sort_order);}
async function browse(env){return (await env.DB.prepare('SELECT id,kind,name,label,image,sort_order FROM owner_browse ORDER BY sort_order,id').all()).results;}
function bannerData(input){const out={};for(const f of ['title','title_en','headline','headline_en','subtitle','subtitle_en'])out[f]=clean(input[f],160);if(!out.title||!out.headline)throw new Error('Título e destaque obrigatórios.');for(const f of ['bg_color','text_color','title_bg_color','title_text_color'])out[f]=/^#[0-9a-fA-F]{6}$/.test(input[f])?input[f]:'#1f2937';out.link_url=safeLink(input.link_url);out.enabled=!!input.enabled;out.sort_order=Math.max(0,Math.min(9999,Number(input.sort_order)||0));for(const f of ['starts_at','ends_at'])out[f]=input[f]&&Number.isFinite(Date.parse(input[f]))?new Date(input[f]).toISOString():null;if(out.starts_at&&out.ends_at&&out.ends_at<=out.starts_at)throw new Error('Período inválido.');out.image_key=/^[a-f0-9-]{36}$/.test(input.image_key||'')?input.image_key:'';return out;}
async function contentRoutes(request,env,path,method,authenticated){
 const db=env.DB;
 if(method==='GET'&&path===PREFIX+'/banners')return json({banners:(await banners(env)).filter(b=>b.status==='active')});
 if(method==='GET'&&path===PREFIX+'/browse'){const items=await browse(env);return json({teams:items.filter(i=>i.kind==='team'),commentary:items.filter(i=>i.kind==='commentary')});}
 const image=path.match(/^\/api\/owner\/banners\/image\/([a-f0-9-]{36})$/);
 if(method==='GET'&&image){
   const rows=(await db.prepare('SELECT mime,data FROM owner_banner_images WHERE id=? ORDER BY part').bind(image[1]).all()).results;
   if(!rows.length)return error('Imagem não encontrada.',404);
   const bytes=new Blob(rows.map(r=>new Uint8Array(r.data)),{type:rows[0].mime});
   return new Response(bytes,{headers:{'Content-Type':rows[0].mime,'X-Content-Type-Options':'nosniff','Cache-Control':'public,max-age=3600'}});
 }
 if(!authenticated)return null;
 if(path===PREFIX+'/admin/orders'&&method==='GET'){const r=await db.prepare('SELECT data FROM owner_orders ORDER BY id DESC LIMIT 500').all();return json({orders:r.results.map(x=>JSON.parse(x.data))});}
 if(path===PREFIX+'/banners/admin'&&method==='GET')return json({banners:await banners(env)});
 if(path===PREFIX+'/banners/admin/image'&&method==='POST'){
   const mime=request.headers.get('Content-Type');if(!['image/png','image/jpeg','image/webp','image/avif'].includes(mime))return error('Formato de imagem inválido.',400);
   const reader=request.body?.getReader();if(!reader)return error('Imagem ausente.',400);
   const chunks=[];let total=0;try{while(true){const {done,value}=await reader.read();if(done)break;total+=value.length;if(total>4*1024*1024){await reader.cancel();return error('Imagem maior que 4 MB.',413);}chunks.push(value);}}finally{reader.releaseLock();}
   if(!total)return error('Imagem vazia.',400);const bytes=new Uint8Array(total);let offset=0;for(const ch of chunks){bytes.set(ch,offset);offset+=ch.length;}
   const id=crypto.randomUUID();const statements=[];for(let i=0;i<total;i+=128*1024){const p=bytes.slice(i,i+128*1024);statements.push(db.prepare('INSERT INTO owner_banner_images(id,part,mime,data) VALUES(?,?,?,?)').bind(id,i/(128*1024),mime,p.buffer));}
   await db.batch(statements);return json({image_key:id,image_url:PREFIX+'/banners/image/'+id},201);
 }
 const bm=path.match(/^\/api\/owner\/banners\/admin\/([a-f0-9-]{36})$/);
 if((path===PREFIX+'/banners/admin'&&method==='POST')||(bm&&method==='PUT')){
   let b;try{b=bannerData(await body(request));}catch(e){return error('Informe título, destaque e período válido.',400);}
   if(b.image_key&&!await db.prepare('SELECT id FROM owner_banner_images WHERE id=? LIMIT 1').bind(b.image_key).first())return error('Imagem não encontrada.',400);
   const id=bm?bm[1]:crypto.randomUUID();const old=bm?await db.prepare('SELECT image_key FROM owner_banners WHERE id=?').bind(id).first():null;if(bm&&!old)return error('Banner inexistente.',404);
   await db.prepare('INSERT INTO owner_banners(id,data,image_key) VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data,image_key=excluded.image_key').bind(id,JSON.stringify(b),b.image_key).run();
   if(old?.image_key&&old.image_key!==b.image_key)await db.prepare('DELETE FROM owner_banner_images WHERE id=? AND NOT EXISTS(SELECT 1 FROM owner_banners WHERE image_key=?)').bind(old.image_key,old.image_key).run();
   return json({banner:bannerView({...b,id})},bm?200:201);
 }
 if(bm&&method==='DELETE'){const old=await db.prepare('SELECT image_key FROM owner_banners WHERE id=?').bind(bm[1]).first();if(!old)return error('Banner inexistente.',404);await db.batch([db.prepare('DELETE FROM owner_banners WHERE id=?').bind(bm[1]),db.prepare('DELETE FROM owner_banner_images WHERE id=? AND NOT EXISTS(SELECT 1 FROM owner_banners WHERE image_key=?)').bind(old.image_key,old.image_key)]);return json({ok:true});}
 if(path===PREFIX+'/browse/admin'&&method==='GET')return json({items:await browse(env)});
 if(path===PREFIX+'/browse/admin'&&method==='POST'){const x=await body(request);const kind=x.kind,name=clean(x.name,100),label=clean(x.label,60),image=safeLink(x.image);if(!['team','commentary'].includes(kind)||!name)return error('Item inválido.',400);const exists=await db.prepare('SELECT id FROM owner_browse WHERE kind=? AND name=? COLLATE NOCASE').bind(kind,name).first();if(exists)return error('Item já cadastrado.',409);await db.prepare('INSERT INTO owner_browse(kind,name,label,image,sort_order) VALUES(?,?,?,?,(SELECT COALESCE(MAX(sort_order),-1)+1 FROM owner_browse WHERE kind=?))').bind(kind,name,label,image,kind).run();return json({ok:true},201);}
 if(path===PREFIX+'/browse/admin/reorder'&&method==='POST'){const x=await body(request);if(!['team','commentary'].includes(x.kind)||!Array.isArray(x.ids)||x.ids.length>200||!x.ids.every(Number.isInteger)||new Set(x.ids).size!==x.ids.length)return error('Ordem inválida.',400);const current=(await browse(env)).filter(i=>i.kind===x.kind).map(i=>i.id);if(current.length!==x.ids.length||current.some(id=>!x.ids.includes(id)))return error('Lista alterada, atualize.',409);if(x.ids.length)await db.batch(x.ids.map((id,i)=>db.prepare('UPDATE owner_browse SET sort_order=? WHERE id=? AND kind=?').bind(i,id,x.kind)));return json({ok:true});}
 const br=path.match(/^\/api\/owner\/browse\/admin\/(\d+)$/);
 if(br&&method==='PUT'){const x=await body(request);const r=await db.prepare('UPDATE owner_browse SET label=?,image=? WHERE id=?').bind(clean(x.label,60),safeLink(x.image),+br[1]).run();return r.meta.changes?json({ok:true}):error('Item inexistente.',404);}
 if(br&&method==='DELETE'){await db.prepare('DELETE FROM owner_browse WHERE id=?').bind(+br[1]).run();return json({ok:true});}
 if(method==='GET'&&path.startsWith(PREFIX+'/v2/admin/lookup/'))return json({data:[]});
 return null;
}

async function siteSession(r,env){
 const token=getCookie(r,'site_session');
 if(!/^[a-f0-9]{64}$/.test(token))return null;
 const row=await env.DB.prepare('SELECT google_sub,profile,expires_at FROM owner_site_sessions WHERE token_hash=? AND expires_at>?').bind(await digest(token),now()).first();
 return row?{sub:row.google_sub,user:JSON.parse(row.profile),expiresAt:row.expires_at}:null;
}
async function siteAuth(r,env,path,method){
 const db=env.DB;
 if(path===PREFIX+'/site/config'&&method==='GET'){
  const nonce=random();
  await db.batch([db.prepare('DELETE FROM owner_login_challenges WHERE expires_at<=?').bind(now()),db.prepare('INSERT INTO owner_login_challenges(nonce_hash,expires_at) VALUES(?,?)').bind(await digest('site:'+nonce),now()+600)]);
  return json({clientId:env.GOOGLE_CLIENT_ID,nonce});
 }
 if(path===PREFIX+'/site/login'&&method==='POST'){
  let input;try{input=await body(r);}catch{return error('Solicitação inválida.',400);}
  const nonce=input.nonce;
  // O nonce retornado pelo Google é assinado e vinculado ao desafio único no D1.\n  // Não dependa de um cookie de desafio que o navegador pode descartar durante o login.\n  if(typeof nonce!=='string'||!/^[a-f0-9]{64}$/.test(nonce))return error('Desafio de login ausente. Recarregue a página.',401);
  const hash=await digest('site:'+nonce);
  if(!await db.prepare('SELECT nonce_hash FROM owner_login_challenges WHERE nonce_hash=? AND expires_at>?').bind(hash,now()).first())return error('Desafio de login expirado ou já usado. Tente novamente.',401);
  let claims;try{claims=await googleClaims(input.credential,env,nonce);}catch(e){return error('Não foi possível verificar a conta Google ('+e.message+').',401);}
  const consumed=await db.prepare('DELETE FROM owner_login_challenges WHERE nonce_hash=? AND expires_at>?').bind(hash,now()).run();
  if(!consumed.meta.changes)return error('Login já utilizado. Tente novamente.',401);
  const email=claims.email.toLowerCase(), user={email,name:clean(claims.name,120)||email,picture:'',provider:'google',isAdmin:allow(env).includes(email)};
  try{const p=new URL(claims.picture);if(p.protocol==='https:'&&(p.hostname==='googleusercontent.com'||p.hostname.endsWith('.googleusercontent.com')))user.picture=p.href;}catch{}
  const token=random(), expiresAt=now()+TTL;
  await db.batch([db.prepare('DELETE FROM owner_site_sessions WHERE expires_at<=?').bind(now()),db.prepare('INSERT INTO owner_site_sessions(token_hash,google_sub,profile,expires_at) VALUES(?,?,?,?)').bind(await digest(token),claims.sub,JSON.stringify(user),expiresAt)]);
  return json({user,expiresAt},200,{'Set-Cookie':cookie('site_session',token,TTL)});
 }
 if(path===PREFIX+'/site/session'&&method==='GET'){const s=await siteSession(r,env);return s?json({user:s.user,expiresAt:s.expiresAt}):error('Sessão expirada.',401);}
 if(path===PREFIX+'/site/logout'&&method==='POST'){
  const token=getCookie(r,'site_session');if(/^[a-f0-9]{64}$/.test(token))await db.prepare('DELETE FROM owner_site_sessions WHERE token_hash=?').bind(await digest(token)).run();
  return json({ok:true},200,{'Set-Cookie':cookie('site_session','',0)});
 }
 return null;
}
const orderStatuses=['pending','processing','ready','completed','expired','cancelled'];
function orderView(order,admin=false){
 const o=structuredClone(order),released=!!o.paymentAccessGranted||!!o.externalPayment;
 const showLinks=released&&['ready','completed'].includes(o.status);
 o.access={paid:released,showLinks,showPayment:false,showValues:false};
 if(!admin){
  o.items=(o.items||[]).map(item=>{
   if(item.link){const l=item.link;item.link={disabled:!!l.disabled,expiresAt:l.expiresAt||null};if(showLinks&&!l.disabled&&(!l.expiresAt||Date.parse(l.expiresAt)>Date.now()))item.link.url=l.url;}
   return item;
  });
 }
 return o;
}
function buildOrder(input,session){
 if(!input||!Array.isArray(input.items)||!input.items.length||input.items.length>30)throw Error('Selecione de 1 a 30 itens.');
 const seen=new Set();
 const items=input.items.map(i=>{
  const id=clean(String(i?.id??''),160),sport=clean(i?.sport,25);
  if(!/^[A-Za-z0-9_.:-]+$/.test(id)||!['football','multisport','motor','carnaval','allsports'].includes(sport))throw Error('Item inválido.');
  const k=sport+':'+id;if(seen.has(k))throw Error('Item duplicado.');seen.add(k);
  return {id,sport,label:clean(i.label,250),date:clean(i.date,100),meta:clean(i.meta,250),station:clean(i.station,120),link:null};
 });
 const channel=input.contact?.channel,value=clean(input.contact?.value,250);
 if(!['email','whatsapp','telegram','bluesky','x'].includes(channel)||!value)throw Error('Contato inválido.');
 const createdAt=new Date().toISOString();
 return {id:'ORD-'+crypto.randomUUID(),user:session.user,contact:{channel,value},lang:clean(input.lang,12)||'pt-BR',items,notes:clean(input.notes,2000),status:'pending',createdAt,updatedAt:createdAt,paymentAccessGranted:false,paymentExternal:false};
}
async function publicOrders(r,env,path,method){
 const match=path.match(/^\/api\/owner\/orders\/(ORD-[a-f0-9-]{36})$/);
 if(!(path===PREFIX+'/orders'&&['GET','POST'].includes(method))&&!(match&&method==='GET'))return null;
 const s=await siteSession(r,env);if(!s)return error('Faça login para continuar.',401);
 const db=env.DB;
 if(path===PREFIX+'/orders'&&method==='POST'){
  let o;try{o=buildOrder(await body(r),s);}catch(e){return error(e.message,400);}
  await db.batch([db.prepare('INSERT INTO owner_orders(id,data) VALUES(?,?)').bind(o.id,JSON.stringify(o)),db.prepare('INSERT INTO owner_order_identity(order_id,google_sub,created_at) VALUES(?,?,?)').bind(o.id,s.sub,now())]);
  return json({orderId:o.id,linksAvailable:false},201);
 }
 if(match){
  const row=await db.prepare('SELECT o.data FROM owner_orders o JOIN owner_order_identity i ON i.order_id=o.id WHERE o.id=? AND i.google_sub=?').bind(match[1],s.sub).first();
  return row?json(orderView(JSON.parse(row.data))):error('Pedido não encontrado.',404);
 }
 const rows=await db.prepare('SELECT o.data FROM owner_order_identity i JOIN owner_orders o ON o.id=i.order_id WHERE i.google_sub=? ORDER BY i.created_at DESC LIMIT 500').bind(s.sub).all();
 return json({orders:rows.results.map(x=>orderView(JSON.parse(x.data)))});
}
function linkExpiry(hours){
 if(hours===null||hours===0)return null;
 if(!Number.isInteger(hours)||hours<0||hours>8760)throw Error('Validade inválida.');
 return new Date(Date.now()+hours*3600000).toISOString();
}
async function adminOrders(r,env,path,method){
 const m=path.match(/^\/api\/owner\/orders\/(ORD-[a-f0-9-]{36})(?:\/(admin|item\/(\d+)\/link|links\/(disable-all|activate-all)))?$/);
 if(!m)return null;
 const db=env.DB,id=m[1],suffix=m[2],row=await db.prepare('SELECT data FROM owner_orders WHERE id=?').bind(id).first();
 if(!row)return error('Pedido não encontrado.',404);
 const o=JSON.parse(row.data);
 if(method==='GET'&&suffix==='admin')return json(orderView(o,true));
 if(method==='DELETE'&&!suffix){await db.batch([db.prepare('DELETE FROM owner_order_identity WHERE order_id=?').bind(id),db.prepare('DELETE FROM owner_orders WHERE id=?').bind(id)]);return json({success:true});}
 if(method!=='PUT')return error('Método inválido.',405);
 let input={};try{if(r.body)input=await body(r);if(!input||typeof input!=='object'||Array.isArray(input))throw Error('Dados inválidos.');
  if(!suffix){
   const allowed=['status','paymentAccessGranted'];
   if(!Object.keys(input).length||Object.keys(input).some(k=>!allowed.includes(k)))return error('Configuração de pagamento ainda indisponível.',501);
   if('status'in input){if(!orderStatuses.includes(input.status))throw Error('Status inválido.');o.status=input.status;}
   if('paymentAccessGranted'in input){if(typeof input.paymentAccessGranted!=='boolean')throw Error('Acesso inválido.');o.paymentAccessGranted=input.paymentAccessGranted;}
  }else if(m[3]!==undefined){
   const item=o.items[Number(m[3])];if(!item)throw Error('Item não encontrado.');
   if(input.remove===true)item.link=null;
   else{
    const l={...(item.link||{disabled:true,expiresAt:null})};
    if('gdrive_id'in input&&input.gdrive_id)return error('Integração Google Drive ainda indisponível.',501);
    if('url'in input){const u=new URL(input.url);if(u.protocol!=='https:'||u.username||u.password)throw Error('Informe um link HTTPS válido.');l.url=u.href;}
    if(!l.url)throw Error('Informe um link primeiro.');
    if('disabled'in input){if(typeof input.disabled!=='boolean')throw Error('Estado inválido.');l.disabled=input.disabled;}
    if('expiry_hours'in input)l.expiresAt=linkExpiry(input.expiry_hours);
    item.link=l;
   }
  }else if(m[4])for(const item of o.items){if(item.link){item.link.disabled=m[4]==='disable-all';if(m[4]==='activate-all')item.link.expiresAt=linkExpiry(input.expiry_hours??0);}}
  else return error('Operação indisponível.',501);
 }catch(e){return error(e.message,400);}
 o.updatedAt=new Date().toISOString();
 const result=await db.prepare('UPDATE owner_orders SET data=? WHERE id=? AND data=?').bind(JSON.stringify(o),id,row.data).run();
 return result.meta.changes?json({success:true}):error('Pedido alterado. Atualize a página.',409);
}

export default {async fetch(request,env){
  const u=new URL(request.url), path=u.pathname, method=request.method;
  if(!path.startsWith(PREFIX+'/'))return env.ASSETS?env.ASSETS.fetch(request):new Response('Not found',{status:404});
  if(!['GET','POST','PUT','DELETE'].includes(method))return error('Método não permitido.',405);
  if(method!=='GET' && request.headers.get('Origin')!==u.origin)return error('Origem não autorizada.',403);
  if(!env.DB || !env.GOOGLE_CLIENT_ID || !allow(env).length)return error('Administração ainda não configurada.',503);
  try{
    const siteAuthResponse=await siteAuth(request,env,path,method);if(siteAuthResponse)return siteAuthResponse;
    const ordersResponse=await publicOrders(request,env,path,method);if(ordersResponse)return ordersResponse;
    const publicContent=await contentRoutes(request,env,path,method,false);
    if(publicContent)return publicContent;
    if(path===PREFIX+'/auth-health' && method==='GET'){
      try {
        const jwks=await googleKeys();
        await Promise.all(jwks.map(importGoogleKey));
        return json({ok:true,googleKeys:'verified',verification:'RS256'});
      } catch(e) {
        return json({ok:false,stage:e.message},503);
      }
    }
    if(path===PREFIX+'/config' && method==='GET'){
      const nonce=random();
      await env.DB.batch([env.DB.prepare('DELETE FROM owner_login_challenges WHERE expires_at<=?').bind(now()),env.DB.prepare('INSERT INTO owner_login_challenges(nonce_hash,expires_at) VALUES(?,?)').bind(await digest(nonce),now()+600)]);
      return json({clientId:env.GOOGLE_CLIENT_ID,nonce},200,{'Set-Cookie':cookie('owner_nonce',nonce,600)});
    }
    if(path===PREFIX+'/login' && method==='POST'){
      let input;try{input=await body(request);}catch{return error('Solicitação de login inválida.',400);}
      const nonce=input.nonce || getCookie(request,'owner_nonce');
      if(typeof nonce!=='string'||!/^[a-f0-9]{64}$/.test(nonce))return error('Desafio de login ausente. Recarregue a página.',401);
      const hash=await digest(nonce);
      const challenge=await env.DB.prepare('SELECT nonce_hash FROM owner_login_challenges WHERE nonce_hash=? AND expires_at>?').bind(hash,now()).first();
      if(!challenge)return error('Sessão de login expirada. Recarregue a página.',401);
      let claims;
      try{claims=await googleClaims(input.credential,env,nonce);}catch(e){
        const reasons={formato:'Formato da credencial inválido.',emissor:'Emissor Google inválido.',cliente:'O Client ID não corresponde ao site.',validade:'Token expirado ou horário inválido.',desafio:'O Google não retornou o desafio esperado.',email:'E-mail Google não verificado.',rede_google:'O servidor não conseguiu se conectar ao Google (G01).',resposta_google:'Resposta de chaves do Google indisponível (G02).',chaves:'Chave pública do Google indisponível (G03).',importacao:'Falha ao importar a chave pública do Google (G04).',verificacao:'Falha na verificação criptográfica (G05).',assinatura:'Assinatura Google inválida.'};
        return error(reasons[e.message]||'Não foi possível verificar o token Google (G00).', ['rede_google','resposta_google','chaves','importacao','verificacao'].includes(e.message)?503:401);
      }
      const consumed=await env.DB.prepare('DELETE FROM owner_login_challenges WHERE nonce_hash=? AND expires_at>?').bind(hash,now()).run();
      if(!consumed.meta.changes)return error('Desafio de login já usado. Recarregue a página.',401);
      const email=claims.email.toLowerCase();
      if(!allow(env).includes(email))return error('Conta sem permissão administrativa.',403);
      const token=random(), expiry=now()+TTL;
      await env.DB.batch([
        env.DB.prepare('DELETE FROM owner_sessions WHERE expires_at<=?').bind(now()),
        env.DB.prepare('INSERT INTO owner_sessions(token_hash,email,expires_at) VALUES(?,?,?)').bind(await digest(token),email,expiry)
      ]);
      const headers=new Headers({'Cache-Control':'no-store','Content-Type':'application/json','X-Content-Type-Options':'nosniff'});
      headers.append('Set-Cookie',cookie('owner_session',token,TTL));headers.append('Set-Cookie',cookie('owner_nonce','',0));
      return new Response(JSON.stringify({email,name:typeof claims.name==='string'?claims.name.slice(0,120):email}),{headers});
    }
    const session=await currentSession(request,env);
    if(!session)return error('Faça login para continuar.',401);
    const adminOrderResponse=await adminOrders(request,env,path,method);if(adminOrderResponse)return adminOrderResponse;
    const adminContent=await contentRoutes(request,env,path,method,true);if(adminContent)return adminContent;
    if(path===PREFIX+'/session' && method==='GET')return json({email:session.email});
    if(path===PREFIX+'/logout' && method==='POST'){
      await env.DB.prepare('DELETE FROM owner_sessions WHERE token_hash=?').bind(await digest(getCookie(request,'owner_session'))).run();
      return json({ok:true},200,{'Set-Cookie':cookie('owner_session','',0)});
    }
    return error('Funcionalidade ainda não conectada ao backend próprio.',501);
  }catch(e){console.error('Owner API failure', e?.name||'Error');return error('Não foi possível concluir a operação.',500);}
}};


