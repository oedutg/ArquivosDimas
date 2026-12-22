/* Sessão de visitantes do próprio Worker. A autorização é sempre no servidor. */
const Auth = (() => {
 const base=location.origin+'/api/owner';
 const storageKey='sa_site_profile_v1';
 let user=null,expiresAt=0,checking=false,initialized=false;
 const preparing=new WeakSet();
 let providersPromise;
 async function renderProviders(button){
  try{
   const cfg=await (providersPromise ||= request('/site/providers').catch(()=>{providersPromise=null;return {};}));if(!button.isConnected||button.parentElement.querySelector('.site-extra-providers'))return;
   const wrap=document.createElement('div');wrap.className='site-extra-providers';wrap.style.cssText='display:grid;gap:8px;max-width:320px;width:100%;margin:8px auto 0';
   for(const [key,label] of [['microsoft','Microsoft'],['apple','Apple']]){if(!cfg[key])continue;const b=document.createElement('button');b.type='button';b.className='om-oauth-btn om-google';b.style.cssText='display:flex;justify-content:center;align-items:center;gap:10px;width:100%;min-height:44px;box-sizing:border-box;margin:0';b.textContent=(document.documentElement.lang.startsWith('en')?'Continue with ':'Continuar com ')+label;if(key==='microsoft'){const mark=document.createElement('span');mark.setAttribute('aria-hidden','true');mark.style.cssText='width:18px;height:18px;display:grid;grid-template-columns:repeat(2,1fr);gap:2px;flex-shrink:0';for(const color of ['#f25022','#7fba00','#00a4ef','#ffb900']){const square=document.createElement('span');square.style.backgroundColor=color;mark.append(square);}b.prepend(mark);}b.onclick=()=>{const q=new URLSearchParams({return:location.pathname+location.search+location.hash});location.assign(base+'/site/oauth/'+key+'/start?'+q);};wrap.append(b);}
   if(wrap.childElementCount)button.after(wrap);
  }catch{}
 }
 try{localStorage.removeItem('rq_token');localStorage.removeItem('rq_user');localStorage.removeItem('adm_token');localStorage.removeItem('adm_user');}catch{}
 const notify=message=>typeof Utils!=='undefined'&&Utils.showNotification?Utils.showNotification(message,'error'):console.warn(message);
 const changed=()=>document.dispatchEvent(new Event('authchange'));
 function save(data){user=data.user;expiresAt=data.expiresAt;try{localStorage.setItem(storageKey,JSON.stringify({user,expiresAt}));}catch{}}
 function clear(){user=null;expiresAt=0;try{localStorage.removeItem(storageKey);}catch{}}
 async function request(path,options={}){
  const res=await fetch(base+path,{...options,credentials:'same-origin'});
  const data=await res.json().catch(()=>({}));
  if(!res.ok)throw Object.assign(new Error(data.error||'HTTP '+res.status),{status:res.status});
  return data;
 }
 async function verify(){
  if(checking)return;checking=true;
  try{const data=await request('/site/session');save(data);}
  catch(e){if(e.status===401){clear();changed();if(document.querySelector('#rq-dashboard:not(.is-hidden), #rd-content:not(.is-hidden)'))location.reload();}}
  finally{checking=false;}
 }
 async function googleReady(){
  if(window.google?.accounts?.id)return;
  let script=[...document.scripts].find(s=>s.src==='https://accounts.google.com/gsi/client');
  if(!script){script=document.createElement('script');script.src='https://accounts.google.com/gsi/client';script.async=true;document.head.append(script);}
  for(let i=0;i<60;i++){if(window.google?.accounts?.id)return;await new Promise(r=>setTimeout(r,200));}
  throw Error('O login do Google não carregou. Tente novamente.');
 }
 const site={
  get user(){return user;},
  get isLoggedIn(){return !!user&&expiresAt>Date.now()/1000;},
  restore(){
   if(!initialized){initialized=true;const u=new URL(location.href);if(u.searchParams.has('oauth_error')){u.searchParams.delete('oauth_error');history.replaceState(null,'',u);setTimeout(()=>notify('Não foi possível entrar. Tente novamente.'),300);}try{const d=JSON.parse(localStorage.getItem(storageKey)||'null');if(d?.user&&d.expiresAt>Date.now()/1000){user=d.user;expiresAt=d.expiresAt;void verify();}else clear();}catch{clear();}}
   return site.isLoggedIn;
  },
  async login({onSuccess,onError}={}){
   const fail=onError||notify;
   const button=['om-login-google','rq-login-google','rd-login-google'].map(id=>document.getElementById(id)).find(el=>el&&el.getClientRects().length);
   if(!button){fail('Botão de login indisponível. Atualize a página.');return;}
   void renderProviders(button);
   if(preparing.has(button))return;preparing.add(button);
   button.disabled=true;
   try{
    const [cfg]=await Promise.all([request('/site/config'),googleReady()]);
    if(!button.isConnected){preparing.delete(button);return;}
    let host=button.parentElement.querySelector('.site-google-button');
    if(!host){host=document.createElement('div');host.className='site-google-button';host.style.cssText='display:flex;justify-content:center;max-width:100%';button.after(host);}
    host.replaceChildren();
    google.accounts.id.initialize({client_id:cfg.clientId,nonce:cfg.nonce,auto_select:false,callback:async response=>{
     try{const data=await request('/site/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({credential:response.credential,nonce:cfg.nonce})});save(data);initialized=true;changed();onSuccess?.(user,data);}
     catch(e){host.remove();button.hidden=false;button.style.display='';button.disabled=false;preparing.delete(button);fail(e.message);if(button.isConnected)void site.login({onSuccess,onError});}
    }});
    google.accounts.id.renderButton(host,{theme:'filled_black',size:'large',shape:'pill',text:'continue_with',locale:document.documentElement.lang||'pt-BR'});
    button.hidden=true;button.style.display='none';
   }catch(e){preparing.delete(button);button.disabled=false;fail(e.message);}
  },
  async logout(onDone){
   try{await request('/site/logout',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});clear();changed();onDone?.();}
   catch(e){notify(e.message);}
  },
  async fetch(url,options={}, {onExpired}={}){
   const dest=new URL(url,location.origin);
   if(dest.origin!==location.origin||!dest.pathname.startsWith('/api/owner/'))return Response.json({error:'Servidor externo bloqueado.'},{status:403});
   const headers=new Headers(options.headers||{});headers.delete('Authorization');
   const res=await fetch(dest,{...options,headers,credentials:'same-origin'});
   if(res.status===401){clear();changed();notify('Sessão expirada. Entre novamente.');(onExpired||(()=>location.reload()))();}
   return res;
  }
 };
 // A edição de partidas continua no serviço externo; não reaproveita a sessão pública.
 return {site,adminSession:()=>null};
})();

