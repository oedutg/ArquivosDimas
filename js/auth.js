/* Sessão de visitantes do próprio Worker. A autorização é sempre no servidor. */
const Auth = (() => {
 const base=location.origin+'/api/owner';
 const storageKey='sa_site_profile_v1';
 let user=null,expiresAt=0,checking=false,initialized=false;
 const preparing=new WeakSet();
 let providersPromise,contactFieldsPromise;
 async function contactFieldsReady(){
  if(window.ContactFields)return window.ContactFields;
  return contactFieldsPromise ||= (async()=>{
   if(!document.querySelector('link[href*="contact-fields.css"]')){const css=document.createElement('link');css.rel='stylesheet';css.href='/css/contact-fields.css?v=2';document.head.append(css);}
   if(!window.libphonenumber)await import('/js/vendor/libphonenumber/libphonenumber-min.js?v=1.13.19');
   await import('/js/contact-fields.js?v=2');
   return window.ContactFields;
  })().catch(err=>{contactFieldsPromise=null;throw err;});
 }
 async function turnstileReady(){
  if(window.turnstile?.render)return;
  let s=[...document.scripts].find(s=>s.src.startsWith('https://challenges.cloudflare.com/turnstile/v0/api.js'));
  if(!s){s=document.createElement('script');s.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';s.async=true;s.defer=true;document.head.append(s);}
  for(let i=0;i<75;i++){if(window.turnstile?.render)return;await new Promise(r=>setTimeout(r,200));}
  throw Error('O CAPTCHA não carregou. Tente novamente.');
 }
 // Keep the two social sign-in choices aligned without changing the official Google iframe.
 const socialButtonWidth=button=>{
  const parent=button.parentElement,style=getComputedStyle(parent);
  const available=parent.clientWidth-(parseFloat(style.paddingLeft)||0)-(parseFloat(style.paddingRight)||0);
  return Math.max(1,Math.min(248,Math.floor(available||248)));
 };
 async function renderProviders(button,onSuccess,onError){
  try{
   const cfg=await (providersPromise ||= request('/site/providers').catch(()=>{providersPromise=null;return {};}));if((!cfg.microsoft&&(!cfg.manual||!cfg.sitekey))||!button.isConnected||button.parentElement.querySelector('.site-extra-providers'))return;
   const wrap=document.createElement('div');wrap.className='site-extra-providers';wrap.style.cssText='display:grid;gap:12px;max-width:380px;width:100%;margin:12px auto 0;text-align:left;box-sizing:border-box';
   button.after(wrap);
   if(cfg.microsoft){
    const ms=document.createElement('button');ms.type='button';ms.className='site-microsoft-button';
    ms.style.cssText='box-sizing:border-box;display:flex;align-items:center;justify-self:center;width:'+socialButtonWidth(button)+'px;max-width:100%;height:40px;min-height:40px;border:1px solid #202124;border-radius:999px;background:#202124;color:#e8eaed;padding:1px 8px 1px 1px;margin:0;gap:8px;font:500 14px/1.2 "Google Sans",Roboto,Arial,sans-serif;cursor:pointer';
    const mark=document.createElement('span');mark.style.cssText='flex:0 0 36px;display:grid;place-items:center;width:36px;height:36px;border-radius:50%;background:#fff';
    const icon=document.createElementNS('http://www.w3.org/2000/svg','svg');icon.setAttribute('viewBox','0 0 24 24');icon.setAttribute('width','18');icon.setAttribute('height','18');icon.setAttribute('aria-hidden','true');
    [[0,0,'#f25022'],[13,0,'#7fba00'],[0,13,'#00a4ef'],[13,13,'#ffb900']].forEach(([x,y,fill])=>{const r=document.createElementNS(icon.namespaceURI,'rect');for(const [k,v] of Object.entries({x,y,fill,width:11,height:11}))r.setAttribute(k,v);icon.append(r);});
    const label=document.createElement('span');label.style.cssText='flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;text-align:center';label.textContent='Entrar com Microsoft';
    mark.append(icon);ms.append(mark,label);wrap.append(ms);
    ms.onclick=async()=>{ms.disabled=true;try{await site.startMicrosoft('login');}catch(e){ms.disabled=false;(onError||notify)(e.message);}};
   }
   if(!cfg.manual||!cfg.sitekey)return;
   const open=document.createElement('button');open.type='button';open.className='om-oauth-btn om-google';open.style.cssText='width:100%;justify-content:center;min-height:44px;margin:0';open.textContent='Entrar com e-mail e senha';wrap.append(open);
   let widget=null,mode='login',generation=0,busy=false,token='',form;
   function removeWidget(){if(widget!==null){try{window.turnstile?.remove(widget);}catch{}widget=null;}token='';}
   function labelField(label,name,type,autocomplete,min=0,required=true,max=120){const l=document.createElement('label');l.style.cssText='display:grid;gap:5px;font-size:.85rem;font-weight:500;min-width:0';l.textContent=label;const i=document.createElement('input');i.name=name;i.type=type;i.autocomplete=autocomplete;i.required=required;if(min)i.minLength=min;i.maxLength=type==='password'?128:type==='email'?254:max;i.style.cssText='box-sizing:border-box;width:100%;min-width:0;min-height:44px;border-radius:9px;border:1px solid rgba(128,128,128,.36);background:rgba(128,128,128,.12);color:inherit;padding:10px 12px;font:inherit';l.append(i);form.append(l);return i;}
   async function render(){
    const version=++generation;removeWidget();form?.remove();open.hidden=true;
    form=document.createElement('form');form.style.cssText='display:grid;gap:12px;padding:14px;background:rgba(128,128,128,.08);border:1px solid rgba(128,128,128,.25);border-radius:13px;box-sizing:border-box;width:100%;min-width:0';wrap.append(form);
    const h=document.createElement('strong');h.textContent=mode==='signup'?'Criar conta':'Entrar na sua conta';form.append(h);
    if(mode==='signup')labelField('Nome','name','text','name');
    labelField('E-mail','email','email','email');let phoneControl,countryControl,contactLoadError=false;
    if(mode==='signup'){
     labelField('Confirmar e-mail','emailConfirm','email','off');
     try{
      const controls=await contactFieldsReady();if(generation!==version||!form.isConnected)return;
      phoneControl=controls.createPhone({country:'BR'});const phoneLabel=document.createElement('strong');phoneLabel.textContent='WhatsApp / telefone (opcional)';phoneLabel.style.fontSize='.85rem';form.append(phoneLabel,phoneControl.element);
      labelField('Telegram (opcional)','telegram','text','off',0,false,100);
      countryControl=controls.createCountry({onChange:c=>{if(c)phoneControl.setCountry(c.iso);},label:'País (opcional)'});const countryLabel=document.createElement('label');countryLabel.textContent='País (opcional)';countryLabel.style.fontSize='.85rem';countryLabel.htmlFor=countryControl.input.id;form.append(countryLabel,countryControl.element);
     }catch{contactLoadError=true;labelField('WhatsApp / telefone (opcional)','phone','tel','tel',0,false,40);labelField('Telegram (opcional)','telegram','text','off',0,false,100);labelField('País (opcional)','country','text','country-name',0,false,80);}
    }labelField('Senha','password','password',mode==='signup'?'new-password':'current-password',mode==='signup'?8:0);
    if(mode==='signup'){labelField('Confirmar senha','confirm','password','new-password',8);const tip=document.createElement('small');tip.style.opacity='.72';tip.textContent='Use pelo menos 8 caracteres. Guarde sua senha: a recuperação por e-mail ainda não está disponível.';form.append(tip);}
    const host=document.createElement('div');host.style.cssText='display:flex;justify-content:center;min-width:0;width:100%;overflow:visible';form.append(host);
    const status=document.createElement('div');status.setAttribute('role','status');status.style.cssText='font-size:.8rem;line-height:1.35;color:#ff9999';form.append(status);if(contactLoadError)status.textContent='Seletor de países indisponível. Você pode preencher os campos manualmente.';
    const submit=document.createElement('button');submit.type='submit';submit.className='om-oauth-btn om-google';submit.style.cssText='width:100%;min-height:44px;justify-content:center;margin:0';submit.textContent=mode==='signup'?'Criar conta':'Entrar';submit.disabled=true;form.append(submit);
    const switchMode=document.createElement('button');switchMode.type='button';switchMode.style.cssText='border:0;background:none;color:inherit;text-decoration:underline;font:inherit;font-size:.85rem;padding:8px;cursor:pointer';switchMode.textContent=mode==='signup'?'Já tenho uma conta':'Criar uma conta';form.append(switchMode);
    switchMode.onclick=()=>{if(!busy){mode=mode==='signup'?'login':'signup';void render();}};
    async function renderCaptcha(){
     try{await turnstileReady();if(generation!==version||!host.isConnected)return;widget=window.turnstile.render(host,{sitekey:cfg.sitekey,action:mode,'response-field':false,theme:'auto',size:host.clientWidth<300?'compact':'flexible',callback:v=>{if(version!==generation)return;token=v;submit.disabled=busy;},'expired-callback':()=>{if(version!==generation)return;token='';submit.disabled=true;status.textContent='CAPTCHA expirado. Tente novamente.';window.turnstile.reset(widget);},'error-callback':()=>{if(version!==generation)return;token='';submit.disabled=true;status.textContent='Falha ao carregar o CAPTCHA. Recarregue a página.';}});}
     catch(e){status.textContent=e.message;}
    }
    form.onsubmit=async e=>{
     e.preventDefault();if(busy||!token)return;
     const data=Object.fromEntries(new FormData(form));if(mode==='signup'&&phoneControl){try{data.phone=phoneControl.getValue();data.country=countryControl.getValue();}catch(err){status.textContent=err.message;return;}}if(mode==='signup'&&data.email.trim().toLowerCase()!==data.emailConfirm.trim().toLowerCase()){status.textContent='Os e-mails precisam ser iguais.';return;}if(mode==='signup'&&data.password!==data.confirm){status.textContent='As senhas precisam ser iguais.';return;}
     data.captcha=token;token='';busy=true;submit.disabled=true;switchMode.disabled=true;status.textContent='';try{
      const d=await request('/site/password/'+mode,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});removeWidget();form.reset();save(d);initialized=true;changed();onSuccess?.(user,d);
     }catch(err){status.textContent=err.message;token='';try{window.turnstile.reset(widget);}catch{}}
     finally{busy=false;switchMode.disabled=false;submit.disabled=!token;}
    };
    void renderCaptcha();
   }
   open.onclick=()=>void render();
  }catch(e){onError?.(e.message);}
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
  async providers(){return providersPromise ||= request('/site/providers').catch(()=>{providersPromise=null;return {};});},
  async startMicrosoft(mode='login'){
   const data=await request('/site/microsoft/start',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({mode,next:location.pathname+location.search+location.hash})});
   const url=new URL(data.url);if(url.origin!=='https://login.microsoftonline.com')throw Error('Destino de login inválido.');
   location.assign(url.href);
  },
  async linkGoogle(host,callback){
   const [cfg]=await Promise.all([request('/site/account/google-challenge',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'}),googleReady()]);
   host.replaceChildren();
   google.accounts.id.initialize({client_id:cfg.clientId,nonce:cfg.nonce,auto_select:false,callback:response=>callback({credential:response.credential,nonce:cfg.nonce})});
   google.accounts.id.renderButton(host,{theme:'filled_black',size:'large',shape:'pill',text:'continue_with',locale:'pt-BR'});
  },
  get user(){return user;},
  get isLoggedIn(){return !!user&&expiresAt>Date.now()/1000;},
  restore(){
   if(!initialized){initialized=true;const u=new URL(location.href);if(u.searchParams.has('oauth_error')){u.searchParams.delete('oauth_error');history.replaceState(null,'',u);setTimeout(()=>notify('Não foi possível entrar. Tente novamente.'),300);}try{const d=JSON.parse(localStorage.getItem(storageKey)||'null');if(d?.user&&d.expiresAt>Date.now()/1000){user=d.user;expiresAt=d.expiresAt;void verify();}else clear();}catch{clear();}}
   return site.isLoggedIn;
  },
  async login({onSuccess,onError}={}){
   const fail=onError||notify;
   const button=['om-login-google','rq-login-google','rd-login-google','account-login-google'].map(id=>document.getElementById(id)).find(el=>el&&el.getClientRects().length);
   if(!button){fail('Botão de login indisponível. Atualize a página.');return;}
   void renderProviders(button,onSuccess,onError);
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
    google.accounts.id.renderButton(host,{theme:'filled_black',size:'large',shape:'pill',width:String(socialButtonWidth(button)),text:'continue_with',locale:document.documentElement.lang||'pt-BR'});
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

