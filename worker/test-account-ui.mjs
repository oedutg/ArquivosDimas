import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const html=read('account.html'),css=read('css/account.css'),source=read('js/account.js');
const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);
assert.equal(new Set(ids).size,ids.length,'unique HTML IDs');
for(const [,id] of source.matchAll(/\$\('([^']+)'\)/g))assert.ok(ids.includes(id),'missing '+id);
for(const [,id] of html.matchAll(/\b(?:for|aria-labelledby)="([^"]+)"/g))assert.ok(ids.includes(id),'missing label '+id);
for(const [,id] of html.matchAll(/href="#([^"]+)"/g))assert.ok(ids.includes(id),'missing icon '+id);
assert.ok(html.includes('account.css?v=4')&&html.includes('account.js?v=6'));
assert.ok(css.includes('@media(max-width:340px)')&&css.includes('@media(min-width:680px)'));
assert.match(css,/\.account-google-host iframe\{color-scheme:light;background-color:transparent/);
assert.ok(css.includes('var(--bg-primary)')&&css.includes('var(--text-primary)'));
assert.ok(!html.includes('http://')||html.includes('http://www.w3.org/2000/svg'));
class Element {
 constructor(tag='div'){this.tagName=tag;this.children=[];this.dataset={};this.hidden=false;this.disabled=false;this.value='';this.textContent='';this.open=false;this.listeners={};this.attrs={};this.classes=new Set();this.classList={toggle:(key,value)=>{value?this.classes.add(key):this.classes.delete(key);}};}
 append(...nodes){this.children.push(...nodes);nodes.forEach(x=>x.parent=this);}
 replaceChildren(...nodes){this.children=[];this.append(...nodes);}
 get firstElementChild(){return this.children[0];}
 replaceWith(el){const i=this.parent.children.indexOf(this);this.parent.children[i]=el;el.parent=this.parent;}
 setAttribute(k,v){this.attrs[k]=v;}
 removeAttribute(k){delete this.attrs[k];}
 addEventListener(k,fn){(this.listeners[k]||=[]).push(fn);}
 emit(k){for(const fn of this.listeners[k]||[])fn({preventDefault(){}});}
 showModal(){this.open=true;}
 close(){this.open=false;this.emit('close');}
 reset(){for(const f of Object.values(this.elements||{}))f.value='';}
 focus(){}
 querySelector(selector){if(selector==='.account-dialog-status')return this.status;if(selector==='p')return this.paragraph;return null;}
 querySelectorAll(selector){if(selector==='button,input')return this.controls||[];if(selector==='input[data-password-field]')return this.passwords||[];if(selector==='[data-password-toggle]')return this.passwordToggles||[];if(selector==='.account-google-host')return this.hosts||[];if(selector==='[data-close]')return this.closers||[];return [];}
}
const tick=()=>new Promise(r=>setImmediate(r));
const event={preventDefault(){}};
const sample={
 id:'test-account',name:'Pessoa Teste',email:'teste@example.com',email_verified:1,phone:'',telegram:'',country:'Brasil',
 identities:[{provider:'google',email:'teste@example.com'}]
};
async function fixture(initial=sample,logged=true,microsoft=true){
 let a=structuredClone(initial);const map=Object.fromEntries(ids.map(id=>[id,new Element()]));
 const $=id=>map[id],calls=[],proofs=[];let reloaded=false;let fail=null;
 $('account-verified').append(new Element('svg'),$('account-verified-text'));
 $('account-auth').paragraph=new Element('p');
 const buttons=Object.keys({name:1,email:1,phone:1,telegram:1,country:1}).map(key=>{const b=new Element('button');b.dataset.edit=key;return b;});
 const dialogs=Object.entries(map).filter(([id])=>id.endsWith('-dialog')).map(([,el])=>{el.status=new Element('p');el.controls=[];el.hosts=[];el.closers=[];return el;});
 const setForm=(id,dialog,keys)=>{const form=$(id);form.elements=Object.fromEntries(keys.map(name=>{const input=new Element('input');input.type=['current','password','confirm'].includes(name)?'password':'text';return [name,input];}));$(dialog).controls.push(...Object.values(form.elements));return form;};
 const f=setForm('account-link-form','account-link-dialog',['email','password']);
 const p=setForm('account-password','account-password-dialog',['current','password','confirm']);
 const cp=setForm('account-create-password','account-create-password-dialog',['password','confirm']);
 const passwordToggles=[];
 for(const [dialog,form,key,id,label] of [
 ['account-link-dialog',f,'password','account-link-password','senha da conta'],
 ['account-password-dialog',p,'current','account-current-password','senha atual'],
 ['account-password-dialog',p,'password','account-new-password','nova senha'],
 ['account-password-dialog',p,'confirm','account-confirm-password','confirmação da nova senha'],
 ['account-create-password-dialog',cp,'password','account-create-new-password','nova senha'],
 ['account-create-password-dialog',cp,'confirm','account-create-confirm-password','confirmação de senha']]){
  map[id]=form.elements[key];
  const toggle=new Element('button');toggle.dataset.passwordToggle=id;toggle.dataset.passwordLabel=label;toggle.textContent='Mostrar';
  passwordToggles.push(toggle);($(dialog).passwordToggles||=[]).push(toggle);($(dialog).passwords||=[]).push(form.elements[key]);$(dialog).controls.push(toggle);
 }

 $('account-edit-dialog').controls.push($('account-edit-value'));
 $('account-link-dialog').hosts.push($('account-google-link'));
 $('account-email-dialog').hosts.push($('account-email-google'));
 $('account-create-password-dialog').hosts.push($('account-google-create-password'));
 let contactValue='';
 const ContactFields={displayPhone:v=>v,createPhone:({value})=>{contactValue=value;return {element:new Element(),focus(){},getValue:()=>contactValue};},createCountry:({value})=>{contactValue=value;return {element:new Element(),focus(){},getValue:()=>contactValue};}};
 const session={
  user:{provider:a.identities[0].provider,picture:''},
  restore:()=>logged,
  providers:async()=>({microsoft}),
  startMicrosoft:async mode=>{calls.push(['microsoft',mode]);},
  login:async()=>{calls.push(['login']);},
  logout:async cb=>{calls.push(['logout']);cb();},
  linkGoogle:async(host,callback)=>{proofs.push(callback);},
  fetch:async(path,options)=>{
   const data=options.body===undefined?undefined:JSON.parse(options.body);calls.push([path,options.method,data]);
   if(fail){const msg=fail;fail=null;return Response.json({error:msg},{status:400});}
   if(options.method==='PUT'){a={...a,...data};}
   if(path.endsWith('/link')){a.identities=[{provider:'google',email:a.email},{provider:'manual',email:data.email}];}
   if(path.endsWith('/create-password')){a.identities=[...a.identities,{provider:'manual',email:a.email}];}
   return Response.json({account:structuredClone(a),provider:initial.identities[0].provider});
  }
 };
 const document={getElementById:$,querySelectorAll:sel=>sel==='.account-dialog'?dialogs:sel==='[data-edit]'?buttons:sel==='[data-password-toggle]'?passwordToggles:[],createElement:tag=>new Element(tag),createElementNS:(_,tag)=>new Element(tag),dispatchEvent(){}};
 class FormData{constructor(form){this.data=Object.entries(form.elements).filter(([,el])=>!el.disabled).map(([k,el])=>[k,el.value]);}*[Symbol.iterator](){yield* this.data;}}
 vm.runInNewContext(source,{ContactFields,Auth:{site:session},document,URL,Response,FormData,Event:class{},location:{href:'https://arquivos.arthurdimas.com.br/account.html',reload:()=>{reloaded=true;}}});
 await tick();await tick();
 return {map,$,calls,proofs,f,p,cp,buttons,failNext:msg=>{fail=msg;},wasReloaded:()=>reloaded,setContact:v=>{contactValue=v;},passwordToggles};
}
const c=await fixture();
assert.equal(c.$('account-name').textContent,sample.name);assert.equal(c.$('account-session-provider').textContent,'Sessão atual: Google');
assert.equal(c.$('account-initials').textContent,'PT');
assert.equal(c.$('account-verified-text').textContent,'E-mail verificado');
assert.equal(c.$('account-identities').children.length,3);
c.$('account-identities').children[1].emit('click');await tick();assert.deepEqual(c.calls.at(-1),['microsoft','link']);
assert.equal(c.$('account-password-open').hidden,true);
c.buttons.find(x=>x.dataset.edit==='phone').emit('click');
assert.ok(c.$('account-edit-dialog').open);c.setContact('+5582999999999');
c.$('account-profile').onsubmit(event);await tick();await tick();
assert.equal(c.calls.at(-1)[2].phone,'+5582999999999');assert.equal(c.calls.at(-1)[2].country,'Brasil');
assert.equal(c.$('account-edit-dialog').open,false);
c.buttons.find(x=>x.dataset.edit==='country').emit('click');c.setContact('Portugal');c.$('account-profile').onsubmit(event);await tick();await tick();assert.equal(c.calls.at(-1)[2].country,'Portugal');assert.equal(c.calls.at(-1)[2].phone,'+5582999999999');
c.buttons.find(x=>x.dataset.edit==='name').emit('click');c.$('account-edit-value').value='Nome editado';c.failNext('Erro simulado');
c.$('account-profile').onsubmit(event);await tick();await tick();
assert.equal(c.$('account-edit-dialog').status.textContent,'Erro simulado');assert.ok(c.$('account-edit-dialog').open);c.$('account-edit-dialog').close();
c.$('account-identities').children[2].emit('click');assert.ok(c.$('account-manual-choice-dialog').open);c.$('account-link-existing-open').onclick();assert.ok(c.$('account-link-dialog').open);
c.f.elements.email.value='outra@example.com';c.f.elements.password.value='senhaTeste';c.passwordToggles[0].emit('click');assert.equal(c.f.elements.password.type,'text');assert.equal(c.passwordToggles[0].textContent,'Ocultar');
c.f.onsubmit(event);await tick();await tick();
await c.proofs.at(-1)({nonce:'fake',credential:'fake'});await tick();
assert.equal(c.calls.at(-1)[0],'/api/owner/site/account/link');assert.equal(c.calls.at(-1)[2].password,'senhaTeste');
assert.equal(c.$('account-password-open').hidden,false);assert.equal(c.$('account-link-dialog').open,false);
assert.equal(c.f.elements.password.value,'');assert.equal(c.f.elements.password.type,'password');
c.buttons.find(x=>x.dataset.edit==='email').emit('click');c.$('account-email-update').onclick();await tick();await tick();
await c.proofs.at(-1)({nonce:'fake',credential:'fake'});assert.equal(c.calls.at(-1)[0],'/api/owner/site/account/email');
c.$('account-password-open').onclick();c.p.elements.current.value='12345678';c.p.elements.password.value='123456789';c.p.elements.confirm.value='123456789';
c.p.onsubmit(event);await tick();await tick();assert.equal(c.calls.at(-1)[0],'/api/owner/site/account/password');
c.$('account-revoke').onclick();c.$('account-revoke-confirm').onclick();await tick();await tick();assert.equal(c.calls.at(-1)[0],'/api/owner/site/account/sessions/revoke');
c.$('account-logout').onclick();await tick();assert.ok(c.wasReloaded());
const m=await fixture({...sample,email_verified:0,identities:[{provider:'manual',email:sample.email}]});
assert.equal(m.$('account-password-open').hidden,false);assert.equal(m.$('account-session-provider').textContent,'Sessão atual: E-mail e senha');assert.equal(m.$('account-email-update').hidden,true);
assert.equal(m.$('account-verified-text').textContent,'E-mail não verificado');
m.$('account-identities').children[0].emit('click');m.f.elements.password.value='senhaTeste';m.f.onsubmit(event);await tick();await tick();m.passwordToggles[0].emit('click');m.$('account-link-dialog').close();assert.equal(m.f.elements.password.type,'password');assert.equal(m.f.elements.password.value,'');
const count=m.calls.length;await m.proofs.at(-1)({nonce:'fake',credential:'fake'});assert.equal(m.calls.length,count,'closed dialog must reject late proof');
const fresh=await fixture();fresh.$('account-identities').children[2].emit('click');assert.ok(fresh.$('account-manual-choice-dialog').open);
fresh.$('account-create-password-open').onclick();assert.ok(fresh.$('account-create-password-dialog').open);assert.equal(fresh.$('account-create-password-email').textContent,sample.email);
fresh.cp.elements.password.value='new-secret-test';fresh.cp.elements.confirm.value='mismatch';fresh.cp.onsubmit(event);assert.equal(fresh.$('account-create-password-dialog').status.textContent,'As senhas não coincidem.');
fresh.cp.elements.confirm.value='new-secret-test';fresh.cp.onsubmit(event);await tick();await tick();await fresh.proofs.at(-1)({nonce:'fake',credential:'fake'});await tick();
assert.equal(fresh.calls.at(-1)[0],'/api/owner/site/account/create-password');assert.equal(fresh.calls.at(-1)[2].password,'new-secret-test');assert.equal(fresh.calls.at(-1)[2].email,undefined);
assert.equal(fresh.cp.elements.password.value,'');assert.equal(fresh.$('account-create-password-dialog').open,false);assert.equal(fresh.$('account-password-open').hidden,false);
const withoutMicrosoft=await fixture(sample,true,false);assert.equal(withoutMicrosoft.$('account-identities').children.length,2);
const visitor=await fixture(sample,false);assert.equal(visitor.$('account-auth').hidden,false);assert.equal(visitor.calls[0][0],'login');
console.log('PASS: account UI DOM simulation, profile edit, validation error, OAuth link/email, late callback, password, sessions, logout and visitor states.');
