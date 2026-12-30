import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const source=read('js/auth.js'),css=read('css/auth-form.css');
assert.match(css,/\.site-auth-card\{/);assert.match(css,/\.site-auth-error:empty\{display:none\}/);
class Element {
 constructor(tag='div'){this.tagName=tag;this.children=[];this.style={};this.attrs={};this.className='';this.textContent='';this.isConnected=true;this.disabled=false;this.value='';}
 remove(){if(this.parentElement){const p=this.parentElement;p.children.splice(p.children.indexOf(this),1);this.parentElement=null;this.isConnected=false;}}
 append(...items){for(const e of items){if(e.parentElement)e.remove();this.children.push(e);e.parentElement=this;e.isConnected=true;}}
 after(el){const parent=this.parentElement;parent.children.splice(parent.children.indexOf(this)+1,0,el);el.parentElement=parent;}
 replaceChildren(...items){this.children=[];this.append(...items);}
 walk(){return this.children.flatMap(c=>[c,...c.walk()]);}
 querySelector(q){return this.walk().find(e=>e.className===q.slice(1))||null;}
 setAttribute(key,value){this.attrs[key]=value;}
 getClientRects(){return [1];}
 reset(){for(const e of this.walk())if(e.name)e.value='';}
}
class FormData{constructor(form){this.pairs=form.walk().filter(e=>e.name&&!e.disabled).map(e=>[e.name,e.value]);}*[Symbol.iterator](){yield* this.pairs;}}
const tick=()=>new Promise(r=>setImmediate(r));
async function fixture(width,microsoft=true){
 const parent=new Element(),button=new Element('button');parent.clientWidth=width;parent.append(button);
 const calls=[],requests=[],destinations=[],errors=[],successes=[],captchaActions=[];
 const document={documentElement:{lang:'pt-BR'},head:new Element('head'),querySelector:()=>({}),getElementById:id=>id==='rq-login-google'?button:null,createElement:tag=>Object.assign(new Element(tag),tag==='section'?{clientWidth:width}:{}),createElementNS:(ns,tag)=>Object.assign(new Element(tag),{namespaceURI:ns}),dispatchEvent(){}};
 const google={accounts:{id:{initialize(){},renderButton(host,opts){calls.push(opts);}}}};
 const location={origin:'https://arquivos.arthurdimas.com.br',pathname:'/my-requests.html',search:'',hash:'',assign:v=>destinations.push(v)};
 const ContactFields={createPhone:()=>({element:new Element(),getValue:()=>'+5511999990000',setCountry(){}}),createCountry:()=>({element:new Element(),input:{id:'country-select'},getValue:()=>'Brasil'})};
 const turnstile={render(host,options){captchaActions.push(options.action);options.callback('captcha-test');return 1;},remove(){},reset(){}};
 const fetch=async(url,opts)=>{requests.push([url,opts]);if(url.endsWith('/providers'))return Response.json({microsoft,manual:true,sitekey:'fake'});if(url.endsWith('/config'))return Response.json({clientId:'fake',nonce:'fake'});if(url.endsWith('/microsoft/start'))return Response.json({url:'https://login.microsoftonline.com/common/oauth2/v2.0/authorize?mock=true'});if(url.includes('/site/password/'))return Response.json({user:{name:'Demo'},expiresAt:99999});throw Error(url);};
 const ctx={document,window:{google,turnstile,ContactFields},google,location,fetch,URL,Response,Headers,FormData,Event:class{},localStorage:{removeItem(){},setItem(){}},getComputedStyle:()=>({paddingLeft:'12px',paddingRight:'12px'}),console};
 vm.runInNewContext(source+'\n globalThis.authTest=Auth;',ctx);
 await ctx.authTest.site.login({onError:e=>errors.push(e),onSuccess:v=>successes.push(v)});await tick();await tick();
 assert.deepEqual(errors,[]);assert.equal(calls.length,1);
 const card=parent.querySelector('.site-auth-card'),wrap=card.querySelector('.site-extra-providers'),ms=wrap.children.find(e=>e.className==='site-microsoft-button');
 assert.equal(calls[0].width,String(Math.min(248,width-24)));assert.equal(calls[0].theme,'filled_black');assert.equal(calls[0].shape,'pill');
 assert.equal(card.querySelector('.site-auth-title').textContent,'Bem-vindo de volta');assert.equal(wrap.querySelector('.site-auth-divider').textContent,'Ou continue com e-mail');
 const form=wrap.querySelector('.site-auth-form');assert.ok(form);const fields=()=>form.walk().filter(e=>e.name);assert.deepEqual(fields().map(e=>e.name),['email','password']);
 assert.equal(captchaActions[0],'login');const pass=fields()[1],toggle=form.querySelector('.site-password-toggle');toggle.onclick();assert.equal(pass.type,'text');toggle.onclick();assert.equal(pass.type,'password');
 if(microsoft){
  assert.ok(ms);assert.match(ms.style.cssText,new RegExp('width:'+calls[0].width+'px'));assert.match(ms.style.cssText,/height:40px/);assert.match(ms.style.cssText,/border-radius:999px/);assert.equal(ms.children[0].children[0].children.length,4);assert.equal(ms.children[1].textContent,'Entrar com Microsoft');
  await ms.onclick();assert.deepEqual(JSON.parse(requests.at(-1)[1].body),{mode:'login',next:'/my-requests.html'});assert.equal(destinations[0],'https://login.microsoftonline.com/common/oauth2/v2.0/authorize?mock=true');
 }else assert.equal(ms,undefined);
 if(width===390&&microsoft){
  const switchMode=form.querySelector('.site-auth-switch-button');switchMode.onclick();await tick();await tick();
  const signup=wrap.querySelector('.site-auth-form');assert.notEqual(form,signup);assert.equal(card.querySelector('.site-auth-title').textContent,'Crie sua conta');assert.ok(signup.walk().some(e=>e.name==='emailConfirm'));assert.ok(signup.walk().some(e=>e.name==='confirm'));assert.ok(signup.walk().some(e=>e.name==='telegram'));assert.equal(captchaActions.at(-1),'signup');
  signup.querySelector('.site-auth-switch-button').onclick();await tick();const current=wrap.querySelector('.site-auth-form');assert.equal(captchaActions.at(-1),'login');const ff=current.walk().filter(e=>e.name);ff[0].value='example@example.com';ff[1].value='test-password';await current.onsubmit({preventDefault(){}});assert.equal(requests.at(-1)[0].endsWith('/password/login'),true);assert.deepEqual(JSON.parse(requests.at(-1)[1].body),{email:'example@example.com',password:'test-password',captcha:'captcha-test'});assert.equal(successes.length,1);
 }
}
for(const width of [240,320,390,768])await fixture(width);
await fixture(390,false);
console.log('PASS: centered login card, social width and Microsoft control, password visibility, login/signup navigation, CAPTCHA and login submission, optional contact fields and disabled provider (DOM simulation).');
