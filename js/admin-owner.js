/* Sessão administrativa própria, restrita ao Worker atual. */
const OwnerAdmin=(()=>{
 const base=location.origin+'/api/owner';
 CONFIG.REQUEST_API_BASE=base;
 CONFIG.PAYMENTS_API_BASE=base;
 CONFIG.ADMIN_API_BASE=base+'/v2/admin';
 CONFIG.BANNERS_API_BASE=base+'/banners';
 CONFIG.HOME_BROWSE_API_BASE=base+'/browse';
 let user=null, started=false;
 const message=(s)=>{let el=document.getElementById('owner-auth-error');if(!el){el=document.createElement('p');el.id='owner-auth-error';el.setAttribute('role','status');document.getElementById('adm-auth').append(el);}el.textContent=s;};
 const request=async(path,opts={})=>{const r=await fetch(base+path,{credentials:'same-origin',cache:'no-store',...opts});const d=await r.json().catch(()=>({}));if(!r.ok){const e=new Error(d.error||'Erro HTTP '+r.status);e.status=r.status;throw e;}return d;};
 const googleReady=()=>new Promise((resolve,reject)=>{if(window.google?.accounts?.id)return resolve();const script=Array.from(document.scripts).find(s=>s.src.includes('accounts.google.com/gsi/client'));const timer=setTimeout(()=>reject(new Error('O login do Google não carregou. Atualize a página.')),12000);script?.addEventListener('load',()=>{clearTimeout(timer);resolve();},{once:true});script?.addEventListener('error',()=>{clearTimeout(timer);reject(new Error('O login do Google não carregou.'));},{once:true});});
 const session={
  get user(){return user;},
  async restore(){try{const d=await request('/session');user={email:d.email,name:d.name||d.email,picture:d.picture||''};return true;}catch{return false;}},
  async login({onSuccess}={}){
   if(started)return;started=true;
   try{
    const button=document.getElementById('adm-login-google');button.disabled=true;const [config]=await Promise.all([request('/config'),googleReady()]);
    let host=document.getElementById('owner-google-button');if(!host){host=document.createElement('div');host.id='owner-google-button';host.style.display='flex';host.style.justifyContent='center';button.insertAdjacentElement('afterend',host);}
    button.hidden=true;button.style.display='none';host.replaceChildren();
    google.accounts.id.initialize({client_id:config.clientId,nonce:config.nonce,auto_select:false,callback:async response=>{
     try{const d=await request('/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({credential:response.credential,nonce:config.nonce})});user={email:d.email,name:d.name||d.email,picture:d.picture||''};message('');onSuccess?.(user);}
     catch(e){message(e.message+' Tente novamente.');started=false;await session.login({onSuccess});}
    }});
    google.accounts.id.renderButton(host,{theme:'filled_black',size:'large',shape:'pill',text:'continue_with',locale:'pt-BR'});
   }catch(e){started=false;const button=document.getElementById('adm-login-google');button.hidden=false;button.style.display='';button.disabled=false;message(e.message);}
  },
  async logout(onDone){try{await request('/logout',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});user=null;onDone?.();location.reload();}catch(e){message(e.message);}},
  async fetch(url,options={}){
   const dest=new URL(url,location.origin);
   if(dest.origin!==location.origin||!dest.pathname.startsWith('/api/owner/'))return Response.json({error:'Servidor externo bloqueado para operações administrativas.'},{status:400});
   const headers=new Headers(options.headers||{});headers.delete('Authorization');
   const r=await fetch(dest,{...options,headers,credentials:'same-origin',cache:'no-store'});
   if(r.status===401){user=null;location.reload();}
   return r;
  }
 };
 return session;
})();

