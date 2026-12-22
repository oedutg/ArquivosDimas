import assert from 'node:assert/strict';
import worker from './owner.mjs';
const origin='https://example.workers.dev';
const challenges=new Map(),sessions=new Map();
const db={prepare(sql){let args=[];return {bind(...v){args=v;return this;},async first(){if(sql.includes('owner_login_challenges'))return challenges.has(args[0])?{nonce_hash:args[0]}:null;if(sql.includes('owner_sessions'))return sessions.has(args[0])?{email:sessions.get(args[0])}:null;return null;},async run(){let changes=1;if(sql.startsWith('INSERT INTO owner_login_challenges'))challenges.set(args[0],args[1]);if(sql.startsWith('DELETE FROM owner_login_challenges WHERE nonce_hash'))changes=challenges.delete(args[0])?1:0;if(sql.startsWith('INSERT INTO owner_sessions'))sessions.set(args[0],args[1]);return {meta:{changes}};},async all(){return {results:[]};}};},async batch(list){return Promise.all(list.map(s=>s.run()));}};
const env={DB:db,GOOGLE_CLIENT_ID:'test-client',ADMIN_EMAILS:'admin@example.com'};
const req=(path,opts={})=>worker.fetch(new Request(origin+path,opts),env);
const post=(path,data,cookie='')=>req(path,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',Cookie:cookie},body:JSON.stringify(data)});
const key=await crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify']);
const jwk=await crypto.subtle.exportKey('jwk',key.publicKey);jwk.kid='test-key';jwk.alg='RS256';
const originalFetch=globalThis.fetch;globalThis.fetch=async()=>Response.json({keys:[jwk]});
const b64=x=>Buffer.from(x).toString('base64url');
const jwt=async(nonce,opts={})=>{const t=Math.floor(Date.now()/1000);const payload={iss:'https://accounts.google.com',aud:'test-client',iat:t,exp:t+3600,nonce,email:'admin@example.com',sub:'1234',email_verified:true,...opts};const text=b64(JSON.stringify({alg:'RS256',kid:'test-key'}))+'.'+b64(JSON.stringify(payload));return text+'.'+b64(await crypto.subtle.sign('RSASSA-PKCS1-v1_5',key.privateKey,new TextEncoder().encode(text)));};
try{
 assert.equal((await req('/api/owner/events')).status,401);
 assert.equal((await req('/api/owner/events',{method:'POST',body:'{}'})).status,403);
 const config=await req('/api/owner/config');assert.equal(config.status,200);const {nonce}=await config.json();assert.match(nonce,/^[a-f0-9]{64}$/);
 assert.equal((await post('/api/owner/login',{nonce,credential:await jwt(nonce,{aud:'wrong'})})).status,401);
 const token=await jwt(nonce);const login=await post('/api/owner/login',{nonce,credential:token});assert.equal(login.status,200);
 const cookie=login.headers.get('Set-Cookie').match(/owner_session=[a-f0-9]+/)[0];
 assert.equal((await req('/api/owner/session',{headers:{Cookie:cookie}})).status,200);
 assert.equal((await post('/api/owner/login',{nonce,credential:token})).status,401);
 assert.equal((await req('/api/owner/admin/orders',{headers:{Cookie:cookie}})).status,200);
 assert.equal((await req('/api/owner/browse')).status,200);
 assert.equal((await req('/api/owner/banners/admin')).status,401);
 assert.equal((await worker.fetch(new Request(origin+'/api/owner/config'),{})).status,503);
 console.log('Authentication and access checks passed (simulated Google signature and D1).');
}finally{globalThis.fetch=originalFetch;}
