'use strict';
const $=id=>document.getElementById(id);
const api=async(path,method='GET',body)=>{const res=await fetch('/api/owner/'+path,{method,credentials:'same-origin',headers:body===undefined?{}:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});const data=await res.json().catch(()=>({}));if(!res.ok){const e=new Error(data.error||'Serviço indisponível.');e.status=res.status;throw e;}return data;};
const status=(message,error=false)=>{$('status').textContent=message;$('status').classList.toggle('error',error);};
let events=[],editing=null,busy=false;
function dashboard(email){$('login').hidden=true;$('dashboard').hidden=false;$('logout').hidden=false;$('email').textContent=email;}
function clearEditor(){editing=null;$('form').reset();$('editorTitle').textContent='Novo evento';}
function render(){
 const q=$('search').value.trim().toLowerCase(), matches=events.filter(e=>[e.title,e.sport,e.competition,e.event_date].join(' ').toLowerCase().includes(q));
 $('count').textContent=matches.length+' evento(s)';$('list').replaceChildren();
 if(!matches.length){const p=document.createElement('p');p.textContent='Nenhum evento encontrado.';$('list').append(p);}
 for(const e of matches){
  const item=document.createElement('article');item.className='item';
  const info=document.createElement('div'), title=document.createElement('strong'), detail=document.createElement('small');
  title.textContent=e.title;detail.textContent=[e.event_date,e.sport,e.competition].filter(Boolean).join(' · ');info.append(title,detail);
  const actions=document.createElement('div'), edit=document.createElement('button'),del=document.createElement('button');
  edit.textContent='Editar';edit.className='secondary';edit.onclick=()=>{editing=e.id;for(const key of ['title','sport','competition','event_date','media_url','notes'])$('form').elements[key].value=e[key]||'';$('editorTitle').textContent='Editar evento';$('editor').scrollIntoView({behavior:'smooth'});};
  del.textContent='Excluir';del.className='secondary';del.onclick=async()=>{if(busy||!confirm('Excluir este evento do seu acervo?'))return;busy=true;try{await api('events/'+e.id,'DELETE');if(editing===e.id)clearEditor();await load();status('Evento excluído.');}catch(err){handle(err);}finally{busy=false;}};
  actions.append(edit,del);item.append(info,actions);$('list').append(item);
 }
}
async function load(){events=(await api('events')).events;render();}
async function signIn(){
 $('google').replaceChildren();
 try{
  const config=await api('config');
  if(!window.google?.accounts?.id)throw new Error('Não foi possível carregar o login Google.');
  google.accounts.id.initialize({client_id:config.clientId,nonce:config.nonce,auto_select:false,callback:async r=>{try{const user=await api('login','POST',{credential:r.credential,nonce:config.nonce});dashboard(user.email);await load();status('');}catch(e){status(e.message,true);}}});
  google.accounts.id.renderButton($('google'),{theme:'outline',size:'large',text:'signin_with',locale:'pt-BR'});
 }catch(e){status(e.message,true);}
}
function handle(e){status(e.message,true);if(e.status===401||e.status===403)location.reload();}
$('search').oninput=render;
$('new').onclick=()=>{clearEditor();$('editor').scrollIntoView({behavior:'smooth'});};
$('reset').onclick=clearEditor;
$('logout').onclick=async()=>{try{await api('logout','POST',{});location.reload();}catch(e){handle(e);}};
$('form').onsubmit=async ev=>{ev.preventDefault();if(busy)return;busy=true;const button=$('form').querySelector('[type="submit"]');button.disabled=true;try{const data=Object.fromEntries(new FormData($('form')));await api(editing?'events/'+editing:'events',editing?'PUT':'POST',data);clearEditor();await load();status('Evento salvo.');}catch(e){handle(e);}finally{busy=false;button.disabled=false;}};
(async()=>{try{const user=await api('session');dashboard(user.email);await load();}catch(e){if(e.status!==401)status(e.message,true);await signIn();}})();
