import { verifyManual, changeManualPassword, createManualLoginForCustomer } from './manual-auth.mjs';
const now=()=>Math.floor(Date.now()/1000);
const json=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const fail=(error,status=400)=>json({error},status);
export function customerDetails(input={}){
 const out={};
 for(const [key,max] of Object.entries({name:120,phone:40,telegram:100,country:80})){
  if(input[key]===undefined)continue;
  if(typeof input[key]!=='string'||input[key].trim().length>max||/[\u0000-\u001f\u007f]/.test(input[key]))throw Error('Dados de perfil inválidos.');
  out[key]=input[key].trim();
 }
 if('name' in out&&!out.name)throw Error('Informe seu nome.');
 return out;
}
export async function ensureCustomer(db,subject,user,details={}){
 const existing=await db.prepare('SELECT a.* FROM owner_customer_identities i JOIN owner_customer_accounts a ON a.id=i.account_id WHERE i.subject=?').bind(subject).first();
 if(existing)return existing;
 await db.batch([
  db.prepare('INSERT OR IGNORE INTO owner_customer_accounts(id,name,email,email_verified,phone,telegram,country,created_at) VALUES(?,?,?,?,?,?,?,?)').bind(subject,user.name||user.email,user.email,user.provider==='google'?1:0,details.phone||'',details.telegram||'',details.country||'',now()),
  db.prepare('INSERT OR IGNORE INTO owner_customer_identities(subject,account_id,provider,email) VALUES(?,?,?,?)').bind(subject,subject,user.provider,user.email)
 ]);
 return db.prepare('SELECT a.* FROM owner_customer_identities i JOIN owner_customer_accounts a ON a.id=i.account_id WHERE i.subject=?').bind(subject).first();
}
async function accountView(db,id){
 const account=await db.prepare('SELECT id,name,email,email_verified,phone,telegram,country,created_at,blocked FROM owner_customer_accounts WHERE id=?').bind(id).first();
 const identities=(await db.prepare('SELECT provider,email FROM owner_customer_identities WHERE account_id=? ORDER BY provider').bind(id).all()).results;
 return {...account,identities};
}
export async function customerRoutes(r,env,path,method,ctx){
 const base='/api/owner/site/account';
 if(path!==base&&!path.startsWith(base+'/'))return null;
 const s=await ctx.session();if(!s)return fail('Faça login para continuar.',401);
 const db=env.DB,id=s.account.id;
 if(path===base&&method==='GET')return json({account:await accountView(db,id),provider:s.user.provider});
 let input={};if(method!=='GET'){try{input=await ctx.body(r);}catch{return fail('Solicitação inválida.');}}
 if(path===base&&method==='PUT'){
  let d;try{d=customerDetails(input);}catch(e){return fail(e.message);}
  if(!d.name)return fail('Informe seu nome.');
  await db.prepare('UPDATE owner_customer_accounts SET name=?,phone=?,telegram=?,country=? WHERE id=? AND blocked=0').bind(d.name,d.phone||'',d.telegram||'',d.country||'',id).run();
  return json({account:await accountView(db,id)});
 }
 if(path===base+'/google-challenge'&&method==='POST'){
  const nonce=ctx.random();
  await db.batch([db.prepare('DELETE FROM owner_login_challenges WHERE expires_at<=?').bind(now()),db.prepare('INSERT INTO owner_login_challenges(nonce_hash,expires_at) VALUES(?,?)').bind(await ctx.digest('account:'+s.tokenHash+':'+nonce),now()+600)]);
  return json({clientId:env.GOOGLE_CLIENT_ID,nonce});
 }
 if([base+'/link',base+'/email',base+'/link-google',base+'/create-password'].includes(path)&&method==='POST'){
  if(typeof input.nonce!=='string'||!/^[a-f0-9]{64}$/.test(input.nonce))return fail('Confirmação Google inválida.');
  const hash=await ctx.digest('account:'+s.tokenHash+':'+input.nonce);
  if(!await db.prepare('SELECT nonce_hash FROM owner_login_challenges WHERE nonce_hash=? AND expires_at>?').bind(hash,now()).first())return fail('Confirmação expirada.',403);
  let claims;try{claims=await ctx.google(input.credential,env,input.nonce);}catch{return fail('Não foi possível confirmar a conta Google.',403);}
  if(s.user.provider==='google'&&claims.sub!==s.sub)return fail('Confirme a conta Google usada nesta sessão.',403);
  const used=await db.prepare('DELETE FROM owner_login_challenges WHERE nonce_hash=? AND expires_at>?').bind(hash,now()).run();if(!used.meta.changes)return fail('Confirmação já utilizada.',403);
  if(path===base+'/create-password'){
   const linked=await db.prepare("SELECT subject FROM owner_customer_identities WHERE account_id=? AND provider='google'").bind(id).first();
   if(!linked||claims.sub!==linked.subject)return fail('Confirme a conta Google já vinculada.',403);
   const email=claims.email.toLowerCase();
   if(!s.account.email_verified||String(s.account.email).toLowerCase()!==email)return fail('Atualize e confirme o e-mail principal antes de criar a senha.',409);
   const result=await createManualLoginForCustomer(r,env,{accountId:id,googleSubject:claims.sub,email,password:input.password,confirm:input.confirm});
   return result.ok?json({account:await accountView(db,id)}):fail(result.error,result.status);
  }
  if(path===base+'/link-google'){
   if(s.user.provider!=='microsoft')return fail('Use uma sessão Microsoft para este vínculo.',403);
   const email=claims.email.toLowerCase();
   const target=await db.prepare('SELECT account_id FROM owner_customer_identities WHERE subject=?').bind(claims.sub).first();
   if(target?.account_id===id)return json({account:await accountView(db,id)});
   try{
    if(!target){
     const results=await db.batch([
      db.prepare("INSERT INTO owner_customer_identities(subject,account_id,provider,email) SELECT ?,id,'google',? FROM owner_customer_accounts WHERE id=? AND blocked=0").bind(claims.sub,email,id),
      db.prepare("UPDATE owner_customer_accounts SET email=?,email_verified=1 WHERE id=? AND EXISTS(SELECT 1 FROM owner_customer_identities WHERE subject=? AND account_id=?)").bind(email,id,claims.sub,id)
     ]);
     if(!results[0].meta.changes)return fail('Conta indisponível.',403);
     return json({account:await accountView(db,id)});
    }
    const dest=target.account_id;
    const results=await db.batch([
     db.prepare("UPDATE owner_customer_identities SET account_id=? WHERE account_id=? AND EXISTS(SELECT 1 FROM owner_customer_accounts WHERE id=? AND blocked=0) AND EXISTS(SELECT 1 FROM owner_customer_accounts WHERE id=? AND blocked=0) AND NOT EXISTS(SELECT 1 FROM owner_customer_identities WHERE account_id=? AND provider='google')").bind(dest,id,id,dest,id),
     db.prepare("UPDATE owner_customer_accounts SET phone=CASE WHEN phone='' THEN ? ELSE phone END,telegram=CASE WHEN telegram='' THEN ? ELSE telegram END,country=CASE WHEN country='' THEN ? ELSE country END WHERE id=? AND EXISTS(SELECT 1 FROM owner_customer_identities WHERE subject=? AND account_id=?)").bind(s.account.phone,s.account.telegram,s.account.country,dest,s.sub,dest),
     db.prepare('DELETE FROM owner_site_sessions WHERE google_sub IN (SELECT subject FROM owner_customer_identities WHERE account_id=?) AND token_hash<>? AND EXISTS(SELECT 1 FROM owner_customer_identities WHERE subject=? AND account_id=?)').bind(dest,s.tokenHash,s.sub,dest),
     db.prepare('DELETE FROM owner_customer_accounts WHERE id=? AND NOT EXISTS(SELECT 1 FROM owner_customer_identities WHERE account_id=?)').bind(id,id)
    ]);
    if(!results[0].meta.changes)return fail('Conta Google já vinculada ou indisponível.',409);
    return json({account:await accountView(db,dest)});
   }catch{return fail('Conta Google já vinculada ou indisponível.',409);}
  }
  if(path===base+'/email'){
   const linked=await db.prepare("SELECT subject FROM owner_customer_identities WHERE account_id=? AND provider='google'").bind(id).first();
   if(!linked||claims.sub!==linked.subject)return fail('Confirme a conta Google já vinculada.',403);
   const email=claims.email.toLowerCase();
   await db.batch([
    db.prepare('UPDATE owner_customer_accounts SET email=?,email_verified=1 WHERE id=? AND blocked=0').bind(email,id),
    db.prepare('UPDATE owner_customer_identities SET email=? WHERE subject=? AND account_id=?').bind(email,claims.sub,id)
   ]);
   return json({account:await accountView(db,id)});
  }
  // Microsoft sessions may link an existing manual login only after proving the
 // Google identity that already belongs to this same account. Never merge by email.
 if(s.user.provider==='microsoft'){
  const linkedGoogle=await db.prepare("SELECT subject FROM owner_customer_identities WHERE account_id=? AND provider='google'").bind(id).first();
  if(!linkedGoogle||claims.sub!==linkedGoogle.subject)return fail('Confirme a conta Google já vinculada antes de reunir o acesso por senha.',403);
 }else if(!['google','manual'].includes(s.user.provider))return fail('Use uma sessão Google ou e-mail e senha para este vínculo.',403);
  const manual=await verifyManual(r,env,input.email,input.password);if(!manual)return fail('E-mail ou senha inválidos, ou limite de tentativas atingido.',403);
  const manualSub='manual:'+manual.id;
  if(s.user.provider==='manual'&&manualSub!==s.sub)return fail('Confirme a conta manual usada nesta sessão.',403);
  const m=await ensureCustomer(db,manualSub,{provider:'manual',email:manual.email,name:manual.name});
  const g=await ensureCustomer(db,claims.sub,{provider:'google',email:claims.email.toLowerCase(),name:claims.name||claims.email});
  if(m.blocked||g.blocked)return fail('Conta indisponível.',403);
  if(s.user.provider==='microsoft'&&g.id!==id)return fail('Confirme a conta Google já vinculada.',403);
  if(m.id===g.id)return json({account:await accountView(db,g.id)});
  // All identity changes are atomic. UNIQUE(account_id,provider) rejects conflicting links.
  try{
   await db.batch([
    db.prepare("UPDATE owner_customer_identities SET account_id=? WHERE account_id=? AND EXISTS(SELECT 1 FROM owner_customer_accounts WHERE id=? AND blocked=0) AND EXISTS(SELECT 1 FROM owner_customer_accounts WHERE id=? AND blocked=0) AND NOT EXISTS(SELECT 1 FROM owner_customer_identities WHERE account_id=? AND provider='google')").bind(g.id,m.id,m.id,g.id,m.id),
    db.prepare("UPDATE owner_customer_accounts SET email=?,email_verified=1,phone=CASE WHEN phone='' THEN ? ELSE phone END,telegram=CASE WHEN telegram='' THEN ? ELSE telegram END,country=CASE WHEN country='' THEN ? ELSE country END WHERE id=? AND EXISTS(SELECT 1 FROM owner_customer_identities WHERE subject=? AND account_id=?)").bind(claims.email.toLowerCase(),m.phone,m.telegram,m.country,g.id,manualSub,g.id),
    db.prepare('UPDATE owner_customer_identities SET email=? WHERE subject=? AND account_id=? AND EXISTS(SELECT 1 FROM owner_customer_identities WHERE subject=? AND account_id=?)').bind(claims.email.toLowerCase(),claims.sub,g.id,manualSub,g.id),
    db.prepare('DELETE FROM owner_site_sessions WHERE google_sub IN (SELECT subject FROM owner_customer_identities WHERE account_id=?) AND token_hash<>? AND EXISTS(SELECT 1 FROM owner_customer_identities WHERE subject=? AND account_id=?)').bind(g.id,s.tokenHash,manualSub,g.id),
    db.prepare('DELETE FROM owner_customer_accounts WHERE id=? AND NOT EXISTS(SELECT 1 FROM owner_customer_identities WHERE account_id=?)').bind(m.id,m.id)
   ]);
  }catch{return fail('Uma das contas já está vinculada a outra identidade.',409);}
  const linked=await db.prepare('SELECT account_id FROM owner_customer_identities WHERE subject=?').bind(manualSub).first();
  if(linked?.account_id!==g.id)return fail('Não foi possível vincular as contas.',409);
  return json({account:await accountView(db,g.id)});
 }
 if(path===base+'/password'&&method==='POST'){
  const manual=await db.prepare("SELECT subject,email FROM owner_customer_identities WHERE account_id=? AND provider='manual'").bind(id).first();
  if(!manual)return fail('Não há uma senha vinculada.');
  const result=await changeManualPassword(r,env,manual.email,input.current,input.password,input.confirm,manual.subject);
  if(!result)return fail('Senha atual incorreta, nova senha inválida ou limite atingido.',403);
  await db.prepare('DELETE FROM owner_site_sessions WHERE google_sub IN (SELECT subject FROM owner_customer_identities WHERE account_id=?) AND token_hash<>?').bind(id,s.tokenHash).run();
  return json({ok:true});
 }
 if(path===base+'/sessions/revoke'&&method==='POST'){
  await db.prepare('DELETE FROM owner_site_sessions WHERE google_sub IN (SELECT subject FROM owner_customer_identities WHERE account_id=?) AND token_hash<>?').bind(id,s.tokenHash).run();
  return json({ok:true});
 }
 return fail('Operação não encontrada.',404);
}
export async function adminCustomers(r,env,path,method,body){
 const base='/api/owner/admin/users',db=env.DB;
 if(path===base&&method==='GET'){
  const u=new URL(r.url),q=(u.searchParams.get('q')||'').slice(0,120),page=Math.max(0,Math.min(10000,Number.parseInt(u.searchParams.get('page')||'0')||0));
  const list=await db.prepare(`SELECT a.*, (SELECT count(*) FROM owner_order_identity o JOIN owner_customer_identities i ON i.subject=o.google_sub WHERE i.account_id=a.id) AS orders FROM owner_customer_accounts a WHERE (instr(lower(a.email),lower(?))>0 OR instr(lower(a.name),lower(?))>0 OR EXISTS(SELECT 1 FROM owner_customer_identities i WHERE i.account_id=a.id AND instr(lower(i.email),lower(?))>0)) ORDER BY a.created_at DESC,a.id LIMIT 51 OFFSET ?`).bind(q,q,q,page*50).all();
  return json({users:list.results.slice(0,50),more:list.results.length>50});
 }
 if(path===base+'/detail'&&method==='GET'){
  const id=new URL(r.url).searchParams.get('id')||'';
  const account=await accountView(db,id);if(!account.id)return fail('Conta inexistente.',404);
  const orders=(await db.prepare("SELECT o.id,json_extract(o.data,'$.status') AS status,json_extract(o.data,'$.createdAt') AS createdAt,json_extract(o.data,'$.payment.status') AS payment FROM owner_orders o JOIN owner_order_identity oi ON oi.order_id=o.id JOIN owner_customer_identities i ON i.subject=oi.google_sub WHERE i.account_id=? ORDER BY oi.created_at DESC LIMIT 100").bind(id).all()).results;
  return json({account,orders});
 }
 if(path===base+'/block'&&method==='PUT'){
  const x=await body(r);if(typeof x.id!=='string'||typeof x.blocked!=='boolean')return fail('Solicitação inválida.');
  const account=await db.prepare('SELECT id FROM owner_customer_accounts WHERE id=?').bind(x.id).first();if(!account)return fail('Conta inexistente.',404);
  const stmts=[db.prepare('UPDATE owner_customer_accounts SET blocked=? WHERE id=?').bind(x.blocked?1:0,x.id)];
  if(x.blocked)stmts.push(db.prepare('DELETE FROM owner_site_sessions WHERE google_sub IN (SELECT subject FROM owner_customer_identities WHERE account_id=?)').bind(x.id));
  await db.batch(stmts);return json({ok:true});
 }
 return null;
}
