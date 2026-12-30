(() => {
 const $=id=>document.getElementById(id),session=Auth.site,base='/api/owner/site/account';
 const auth=$('account-auth'),main=$('account-main'),content=$('account-content'),loading=$('account-loading');
 const profile=$('account-profile'),link=$('account-link-form'),password=$('account-password'),createPassword=$('account-create-password');
 const notices=$('account-status'),editValue=$('account-edit-value');
 const ns='http://www.w3.org/2000/svg';
 const fields={
  name:{label:'Nome',type:'text',autocomplete:'name',max:120,required:true},
  phone:{label:'WhatsApp / telefone',type:'tel',autocomplete:'tel',max:40},
  telegram:{label:'Telegram',type:'text',autocomplete:'off',max:100,placeholder:'@usuario'},
  country:{label:'País',type:'text',autocomplete:'country-name',max:80}
 };
 let microsoftEnabled=false,activeProvider=null,account=null,editKey=null,contactEditor=null,proofGeneration=0;
 function status(message,error=false){notices.hidden=!message;notices.textContent=message;notices.classList.toggle('is-error',error);}
 function dialogStatus(dialog,message,error=false){const el=dialog.querySelector('.account-dialog-status');el.textContent=message;el.classList.toggle('is-error',error);}
 function icon(name,extra=''){
  const svg=document.createElementNS(ns,'svg'),use=document.createElementNS(ns,'use');
  svg.setAttribute('class','account-icon'+(extra?' '+extra:''));svg.setAttribute('aria-hidden','true');use.setAttribute('href','#ac-'+name);svg.append(use);return svg;
 }
 function span(cls,text){const e=document.createElement('span');e.className=cls;if(text!==undefined)e.textContent=text;return e;}
 async function request(path='',method='GET',data){
  const res=await session.fetch(base+path,{method,headers:{'Content-Type':'application/json'},...(data===undefined?{}:{body:JSON.stringify(data)})});
  const out=await res.json();if(!res.ok)throw Error(out.error||'Não foi possível concluir.');return out;
 }
 function providerRow(provider,identity){
  const google=provider==='google',ms=provider==='microsoft',title=google?'Google':ms?'Microsoft':'E-mail e senha';
  const row=document.createElement(identity?'div':'button');row.className='account-row'+(identity?'':' account-link-add');
  if(!identity){row.type='button';row.addEventListener('click',ms?async()=>{row.disabled=true;try{await session.startMicrosoft('link');}catch(e){row.disabled=false;status(e.message,true);}}:provider==='manual'?openManualChoice:google&&activeProvider==='microsoft'?openGoogleLink:openLink);}
  const mark=span('account-icon-box'+(google?' account-provider-google':''));if(ms){
   const svg=document.createElementNS(ns,'svg');svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('class','account-icon');svg.setAttribute('aria-hidden','true');
   for(const [x,y,fill] of [[0,0,'#f25022'],[13,0,'#7fba00'],[0,13,'#00a4ef'],[13,13,'#ffb900']]){const r=document.createElementNS(ns,'rect');for(const [k,v] of Object.entries({x,y,fill,width:11,height:11}))r.setAttribute(k,v);svg.append(r);}mark.append(svg);
  }else mark.append(icon(google?'google':'mail'));
  const copy=span('account-row-copy');copy.append(span('account-row-title',title),span('account-row-value',identity?identity.email:provider==='manual'?'Criar senha ou vincular conta':'Vincular conta'));
  const result=icon(identity?'check':'plus',identity?'account-linked':'account-chevron');
  if(identity){result.setAttribute('aria-hidden','true');const sr=span('account-provider-state','Vinculada');copy.append(sr);}
  row.append(mark,copy,result);return row;
 }
 function avatar(a){
  $('account-initials').textContent=(a.name||a.email||'?').trim().split(/\s+/).slice(0,2).map(v=>Array.from(v)[0]).join('').toUpperCase()||'?';
  const pic=$('account-picture');pic.hidden=true;pic.removeAttribute('src');
  // Only display Google-hosted pictures from the authenticated session; never accept arbitrary URL.
  try{const url=new URL(session.user?.picture||'');if(session.user?.provider==='google'&&url.protocol==='https:'&&(url.hostname==='googleusercontent.com'||url.hostname.endsWith('.googleusercontent.com'))){pic.onload=()=>{pic.hidden=false;};pic.onerror=()=>{pic.hidden=true;};pic.src=url.href;}}catch{}
 }
 function render(a){
  if(!a||!Array.isArray(a.identities))throw Error('Não foi possível carregar a conta.');
  account=a;const providerLabel={google:'Google',microsoft:'Microsoft',manual:'E-mail e senha'}[activeProvider];$('account-session-provider').textContent=providerLabel?'Sessão atual: '+providerLabel:'';avatar(a);$('account-name').textContent=a.name||a.email||'Minha conta';$('account-hero-email').textContent=a.email||'';
  $('account-verified').hidden=false;$('account-verified').classList.toggle('unverified',!a.email_verified);
  $('account-verified').firstElementChild.replaceWith(icon(a.email_verified?'check':'alert'));
  $('account-verified-text').textContent=a.email_verified?'E-mail verificado':'E-mail não verificado';
  $('account-name-value').textContent=a.name||'Adicionar nome';
  $('account-email').textContent=a.email||'Não informado';
  $('account-phone').textContent=(globalThis.ContactFields?.displayPhone(a.phone)||a.phone)||'Adicionar telefone';
  $('account-telegram').textContent=a.telegram||'Adicionar usuário';
  $('account-country').textContent=a.country||'Adicionar país';
  $('account-email-detail').textContent=a.email+(a.email_verified?' · Verificado':' · Não verificado');
  const google=a.identities.find(i=>i.provider==='google'),manual=a.identities.find(i=>i.provider==='manual');
  $('account-email-note').textContent=google?'Confirme novamente a conta Google vinculada para atualizar o e-mail principal. O endereço do login por senha não será alterado.':manual?'Vincule sua conta Google para confirmar o e-mail principal. A confirmação por código de e-mail ainda não está disponível.':'Vincule uma conta Google para confirmar seu e-mail principal. O endereço Microsoft não é tratado como e-mail verificado.';
  $('account-email-update').hidden=!google;
  $('account-password-open').hidden=!manual;
  const rows=$('account-identities');rows.replaceChildren();
  for(const provider of ['google','microsoft','manual']){
   const identity=a.identities.find(i=>i.provider===provider);
   if(identity||(provider==='microsoft'?microsoftEnabled:provider==='google'?!google:!!google&&!manual))rows.append(providerRow(provider,identity));
  }
  content.hidden=false;loading.hidden=true;
 }
 function openDialog(id){
  const dialog=$(id);if(dialog.open)return dialog;dialogStatus(dialog,'');dialog.showModal();return dialog;
 }
 function closeDialog(dialog){if(dialog.open)dialog.close();}
 function openManualChoice(){if(!account)return;openDialog('account-manual-choice-dialog');}
 $('account-create-password-open').onclick=()=>{
  if(!account?.email_verified||!account.identities.some(i=>i.provider==='google')){status('Vincule uma conta Google e confirme seu e-mail primeiro.',true);return;}
  closeDialog($('account-manual-choice-dialog'));createPassword.reset();$('account-create-password-email').textContent=account.email;openDialog('account-create-password-dialog');
 };
 $('account-link-existing-open').onclick=()=>{closeDialog($('account-manual-choice-dialog'));openLink();};
 function openLink(){
  if(!account)return;
  link.reset();const manual=account.identities.find(i=>i.provider==='manual');link.elements.email.value=manual?.email||'';openDialog('account-link-dialog');
 }
 function openGoogleLink(){
  const dialog=openDialog('account-google-only-dialog');
  void action(dialog,()=>startProof(dialog,'account-google-only-host',async proof=>{
   render((await request('/link-google','POST',proof)).account);closeDialog(dialog);status('Conta Google vinculada. Seus pedidos estão reunidos.');
  }));
 }
 function openEmail(){
  if(!account)return;
  openDialog('account-email-dialog');
 }
 function busy(dialog,active){
  dialog.dataset.busy=active?'true':'false';
  dialog.querySelectorAll('button,input').forEach(el=>{if(active){el.dataset.wasDisabled=el.disabled?'1':'0';el.disabled=true;}else if(el.dataset.wasDisabled!==undefined){el.disabled=el.dataset.wasDisabled==='1';delete el.dataset.wasDisabled;}});
 }
 async function action(dialog,fn){
  if(dialog.dataset.busy==='true')return;
  busy(dialog,true);dialogStatus(dialog,'Aguarde...');
  try{await fn();}catch(e){dialogStatus(dialog,e.message,true);}finally{busy(dialog,false);}
 }
 function setPasswordVisibility(toggle,visible){
  const field=$(toggle.dataset.passwordToggle);if(!field)return;
  field.type=visible?'text':'password';toggle.textContent=visible?'Ocultar':'Mostrar';toggle.setAttribute('aria-pressed',String(visible));toggle.setAttribute('aria-label',(visible?'Ocultar ':'Mostrar ')+toggle.dataset.passwordLabel);
 }
 document.querySelectorAll('[data-password-toggle]').forEach(toggle=>toggle.addEventListener('click',()=>{const field=$(toggle.dataset.passwordToggle);if(field)setPasswordVisibility(toggle,field.type==='password');}));
 for(const dialog of document.querySelectorAll('.account-dialog')){
  dialog.querySelectorAll('[data-close]').forEach(button=>button.addEventListener('click',()=>{if(dialog.dataset.busy!=='true')closeDialog(dialog);}));
  dialog.addEventListener('cancel',e=>{if(dialog.dataset.busy==='true')e.preventDefault();});
  dialog.addEventListener('close',()=>{proofGeneration++;dialogStatus(dialog,'');dialog.querySelectorAll('input[data-password-field]').forEach(input=>{input.type='password';input.value='';});dialog.querySelectorAll('[data-password-toggle]').forEach(toggle=>setPasswordVisibility(toggle,false));dialog.querySelectorAll('.account-google-host').forEach(host=>host.replaceChildren());});
 }
 document.querySelectorAll('[data-edit]').forEach(button=>button.addEventListener('click',()=>{
  if(!account)return;const key=button.dataset.edit;if(key==='email'){openEmail();return;}
  const field=fields[key];if(!field)return;editKey=key;
  $('account-edit-dialog-title').textContent='Editar '+field.label.toLowerCase();$('account-edit-label').textContent=field.label;
  editValue.type=field.type;editValue.autocomplete=field.autocomplete;editValue.maxLength=field.max;editValue.required=!!field.required;editValue.placeholder=field.placeholder||'';editValue.value=account[key]||'';
  contactEditor=null;const host=$('account-contact-editor');host.replaceChildren();host.hidden=true;editValue.hidden=false;editValue.disabled=false;$('account-edit-label').hidden=false;
  if((key==='phone'||key==='country')&&globalThis.ContactFields){
   contactEditor=key==='phone'?ContactFields.createPhone({value:account.phone,country:account.country}):ContactFields.createCountry({value:account.country});
   host.append(contactEditor.element);host.hidden=false;editValue.hidden=true;editValue.disabled=true;$('account-edit-label').hidden=true;
  }
  openDialog('account-edit-dialog');(contactEditor||editValue).focus();
 }));
 profile.onsubmit=e=>{
  e.preventDefault();const dialog=$('account-edit-dialog');if(!account||!fields[editKey])return;
  const data=Object.fromEntries(Object.keys(fields).map(key=>[key,account[key]||'']));try{data[editKey]=contactEditor?contactEditor.getValue():editValue.value;}catch(err){dialogStatus(dialog,err.message,true);return;}
  void action(dialog,async()=>{render((await request('','PUT',data)).account);closeDialog(dialog);status('Informações atualizadas.');});
 };
 async function startProof(dialog,hostId,callback){
  const generation=++proofGeneration,container=$(hostId),host=document.createElement('div');container.replaceChildren(host);
  await session.linkGoogle(host,async proof=>{
   if(!dialog.open||generation!==proofGeneration||dialog.dataset.busy==='true')return;
   proofGeneration++;container.replaceChildren();
   await action(dialog,()=>callback(proof));
  });
  if(dialog.open&&generation===proofGeneration)dialogStatus(dialog,'Confirme sua conta Google para concluir.');
 }
 link.onsubmit=e=>{
  e.preventDefault();const dialog=$('account-link-dialog');
  void action(dialog,()=>startProof(dialog,'account-google-link',async proof=>{
   if(!link.elements.email.value.trim()||!link.elements.password.value)throw Error('Preencha o e-mail e a senha da conta.');
   // Read password only when the Google proof arrives; clear it before sending.
   const data={email:link.elements.email.value,password:link.elements.password.value};link.elements.password.value='';dialog.querySelectorAll('[data-password-toggle]').forEach(toggle=>setPasswordVisibility(toggle,false));
   render((await request('/link','POST',{...data,...proof})).account);closeDialog(dialog);status('Contas vinculadas. Seus pedidos estão reunidos.');
  }));
 };
 createPassword.onsubmit=e=>{
  e.preventDefault();const dialog=$('account-create-password-dialog');
  if(createPassword.elements.password.value!==createPassword.elements.confirm.value){dialogStatus(dialog,'As senhas não coincidem.',true);return;}
  void action(dialog,()=>startProof(dialog,'account-google-create-password',async proof=>{
   const data={password:createPassword.elements.password.value,confirm:createPassword.elements.confirm.value};if(!data.password||data.password!==data.confirm)throw Error('Confirme sua nova senha.');
   createPassword.reset();dialog.querySelectorAll('[data-password-toggle]').forEach(toggle=>setPasswordVisibility(toggle,false));
   render((await request('/create-password','POST',{...data,...proof})).account);closeDialog(dialog);status('Senha criada. Você já pode entrar com seu e-mail sem perder seus pedidos.');
  }));
 };
 $('account-email-update').onclick=()=>{
  const dialog=$('account-email-dialog');
  void action(dialog,()=>startProof(dialog,'account-email-google',async proof=>{
   render((await request('/email','POST',proof)).account);closeDialog(dialog);status('E-mail Google confirmado e atualizado.');
  }));
 };
 $('account-password-open').onclick=()=>{password.reset();openDialog('account-password-dialog');};
 password.onsubmit=e=>{
  e.preventDefault();const dialog=$('account-password-dialog'),data=Object.fromEntries(new FormData(password));
  if(data.password!==data.confirm){dialogStatus(dialog,'As senhas não coincidem.',true);return;}
  password.reset();dialog.querySelectorAll('[data-password-toggle]').forEach(toggle=>setPasswordVisibility(toggle,false));void action(dialog,async()=>{await request('/password','POST',data);closeDialog(dialog);status('Senha alterada. Outras sessões foram encerradas.');});
 };
 $('account-revoke').onclick=()=>openDialog('account-sessions-dialog');
 $('account-revoke-confirm').onclick=()=>{const dialog=$('account-sessions-dialog');void action(dialog,async()=>{await request('/sessions/revoke','POST',{});closeDialog(dialog);status('Outras sessões encerradas.');});};
 $('account-logout').onclick=()=>{const button=$('account-logout');button.disabled=true;void session.logout(()=>location.reload()).finally(()=>{button.disabled=false;});};
 async function show(){
  auth.hidden=true;main.hidden=false;loading.hidden=false;content.hidden=true;status('');
  try{microsoftEnabled=!!(await session.providers()).microsoft;const data=await request();activeProvider=data.provider||session.user?.provider||null;render(data.account);const u=new URL(location.href),result=u.searchParams.get('microsoft');if(result){u.searchParams.delete('microsoft');history.replaceState(null,'',u);status(result==='linked'?'Conta Microsoft vinculada. Seus pedidos estão reunidos.':'Não foi possível vincular a conta Microsoft. Tente novamente.',result!=='linked');}document.dispatchEvent(new Event('authchange'));}
  catch(e){loading.hidden=true;status(e.message,true);}
 }
 const login=()=>session.login({onSuccess:show,onError:message=>{auth.querySelector('p').textContent=message;}});
 $('account-login-google').onclick=login;
 if(session.restore())void show();else{auth.hidden=false;void login();}
})();
