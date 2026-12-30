import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const source=readFileSync(new URL('../js/auth.js',import.meta.url),'utf8');
class Element {
 constructor(tag='div'){this.tagName=tag;this.children=[];this.style={};this.attrs={};this.className='';this.textContent='';this.isConnected=true;this.disabled=false;}
 append(...items){this.children.push(...items);items.forEach(e=>{if(e&&typeof e==='object')e.parentElement=this;});}
 after(el){const parent=this.parentElement;parent.children.splice(parent.children.indexOf(this)+1,0,el);el.parentElement=parent;}
 replaceChildren(...items){this.children=[];this.append(...items);}
 querySelector(q){return this.children.find(e=>e.className===q.slice(1))||null;}
 setAttribute(key,value){this.attrs[key]=value;}
 getClientRects(){return [1];}
}
async function fixture(width,microsoft=true){
 const parent=new Element(),button=new Element('button');parent.clientWidth=width;parent.append(button);
 const calls=[],requests=[],destinations=[],errors=[];
 const document={documentElement:{lang:'pt-BR'},getElementById:id=>id==='rq-login-google'?button:null,createElement:tag=>new Element(tag),createElementNS:(ns,tag)=>Object.assign(new Element(tag),{namespaceURI:ns}),dispatchEvent(){}};
 const google={accounts:{id:{initialize(){},renderButton(host,opts){calls.push(opts);}}}};
 const location={origin:'https://arquivos.arthurdimas.com.br',pathname:'/my-requests.html',search:'',hash:'',assign:v=>destinations.push(v)};
 const fetch=async(url,opts)=>{requests.push([url,opts]);if(url.endsWith('/providers'))return Response.json({microsoft,manual:true,sitekey:'fake'});if(url.endsWith('/config'))return Response.json({clientId:'fake',nonce:'fake'});if(url.endsWith('/microsoft/start'))return Response.json({url:'https://login.microsoftonline.com/common/oauth2/v2.0/authorize?mock=true'});throw Error(url);};
 const context={document,window:{google},google,location,fetch,URL,Response,Headers,Event:class{},localStorage:{removeItem(){}},getComputedStyle:()=>({paddingLeft:'12px',paddingRight:'12px'}),console};
 vm.runInNewContext(source+'\n globalThis.authTest=Auth;',context);
 await context.authTest.site.login({onError:e=>errors.push(e)});await new Promise(resolve=>setImmediate(resolve));
 assert.deepEqual(errors,[]);assert.equal(calls.length,1);
 const wrap=parent.querySelector('.site-extra-providers'),ms=wrap.children.find(e=>e.className==='site-microsoft-button');
 assert.equal(calls[0].width,String(Math.min(248,width-24)));assert.equal(calls[0].theme,'filled_black');assert.equal(calls[0].shape,'pill');
 assert.equal(wrap.children.at(-1).textContent,'Entrar com e-mail e senha');
 if(microsoft){
  assert.ok(ms);assert.match(ms.style.cssText,new RegExp('width:'+calls[0].width+'px'));assert.match(ms.style.cssText,/height:40px/);assert.match(ms.style.cssText,/border-radius:999px/);assert.equal(ms.children[0].children[0].children.length,4);assert.equal(ms.children[1].textContent,'Entrar com Microsoft');
  await ms.onclick();assert.deepEqual(JSON.parse(requests.at(-1)[1].body),{mode:'login',next:'/my-requests.html'});assert.equal(destinations[0],'https://login.microsoftonline.com/common/oauth2/v2.0/authorize?mock=true');
 }else assert.equal(ms,undefined);
}
for(const width of [240,320,390,768])await fixture(width);
await fixture(390,false);
console.log('PASS: shared social-button width, dark pill, Microsoft branding, responsive sizing, Microsoft start and disabled provider; manual login retained (DOM simulation).');
