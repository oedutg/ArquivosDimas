import assert from 'node:assert/strict';
import {oauthRoutes,providerConfig} from './oauth.mjs';
const origin='https://arquivosdimas.ribeiroarthurdimas.workers.dev',prefix='/api/owner/site/oauth/';
const challenges=new Map();
const DB={prepare(sql){return {bind(...a){return {async run(){if(sql.startsWith('INSERT')){challenges.set(a[0],a[1]);return {meta:{changes:1}}}if(sql.startsWith('DELETE')&&sql.includes('nonce_hash')){const b=challenges.delete(a[0]);return {meta:{changes:+b}}}return {meta:{changes:0}}}}}}},async batch(s){for(const x of s)await x.run()}};
const appleKey=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);
const pem='-----BEGIN PRIVATE KEY-----\n'+Buffer.from(await crypto.subtle.exportKey('pkcs8',appleKey.privateKey)).toString('base64')+'\n-----END PRIVATE KEY-----';
const env={DB,MICROSOFT_CLIENT_ID:'ms-client',MICROSOFT_CLIENT_SECRET:'secret',APPLE_CLIENT_ID:'apple-client',APPLE_TEAM_ID:'team',APPLE_KEY_ID:'kid',APPLE_PRIVATE_KEY:pem};
assert.deepEqual(providerConfig({}),{microsoft:false,apple:false});
assert.deepEqual(providerConfig(env),{microsoft:true,apple:true});
const key=await crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify']);
const jwk=await crypto.subtle.exportKey('jwk',key.publicKey);jwk.kid='test';jwk.alg='RS256';
const tid='9188040d-6c67-4c5b-b112-36a304b66dad', b64=v=>Buffer.from(v).toString('base64url');
let expected,profile,exchanges=0;
async function jwt(p,nonce,issuer){const iat=Math.floor(Date.now()/1000),parts=[b64(JSON.stringify({alg:'RS256',kid:'test'})),b64(JSON.stringify({iss:issuer,aud:p==='apple'?'apple-client':'ms-client',sub:'same-sub',tid,nonce,iat,exp:iat+300,email:'test@example.com',email_verified:true}))].join('.');return parts+'.'+b64(await crypto.subtle.sign('RSASSA-PKCS1-v1_5',key.privateKey,new TextEncoder().encode(parts)))}
globalThis.fetch=async (url,opt)=>{const p=url.includes('appleid')?'apple':'microsoft';if(url.endsWith('/token')){exchanges++;assert.equal(opt.body.get('client_id'),p==='apple'?'apple-client':'ms-client');if(p==='microsoft')assert.ok(opt.body.get('code_verifier'));else assert.equal(opt.body.get('client_secret').split('.').length,3);return Response.json({id_token:await jwt(p,expected.nonce,p==='apple'?'https://appleid.apple.com':'https://login.microsoftonline.com/'+tid+'/v2.0')});}return Response.json({keys:[{...jwk,...(p==='microsoft'?{issuer:'https://login.microsoftonline.com/{tenantid}/v2.0'}:{})}]})};
const run=(p,phase,request)=>oauthRoutes(request,env,prefix+p+'/'+phase,request.method,async x=>{profile=x;return {cookie:'site_session=mock; Secure; HttpOnly',data:{user:x.user,expiresAt:123}}});
for(const p of ['microsoft','apple']){
 const start=await run(p,'start',new Request(origin+prefix+p+'/start?return=https://evil.example/'));assert.equal(start.status,302);
 const target=new URL(start.headers.get('Location')),cookie=start.headers.get('Set-Cookie').split(';')[0];expected={nonce:target.searchParams.get('nonce')};const q=new URLSearchParams({state:target.searchParams.get('state'),code:'auth-code'});
 const callback=(params=q)=>new Request(origin+prefix+p+'/callback'+(p==='microsoft'?'?'+params:''),{method:p==='apple'?'POST':'GET',headers:{Cookie:cookie,...(p==='apple'?{'Content-Type':'application/x-www-form-urlencoded'}:{})},...(p==='apple'?{body:params}:{})});
 const bad=await run(p,'callback',callback(new URLSearchParams({state:'invalid',code:'auth-code'})));assert.match(await bad.text(),/oauth_error/);
 const good=await run(p,'callback',callback());assert.ok(good.headers.getSetCookie().some(x=>x.startsWith('site_session=')));assert.match(await good.text(),/my-requests.html/);assert.equal(profile.user.provider,p);assert.equal(profile.user.isAdmin,false);assert.ok(profile.sub.startsWith(p+':'));
 const count=exchanges;const replay=await run(p,'callback',callback());assert.match(await replay.text(),/oauth_error/);assert.equal(exchanges,count);
}
console.log('PASS: OAuth provider flags, Microsoft PKCE and Apple secret, state/nonce, token signature, session isolation, replay rejection, safe return.');
