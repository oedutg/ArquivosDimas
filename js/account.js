(() => {
 const $=id=>document.getElementById(id),session=Auth.site,base='/api/owner/site/account';
 const status=message=>{$('account-status').textContent=message;};
 const auth=$('account-auth'),main=$('account-main'),profile=$('account-profile'),link=$('account-link-form'),password=$('account-password');
 let account;
 async function request(path='',method='GET',data){
  const res=await session.fetch(base+path,{method,headers:{'Content-Type':'application/json'},...(data===undefined?{}:{body:JSON.stringify(data)})});
  const out=await res.json();if(!res.ok)throw Error(out.error||'Não foi possível concluir.');return out;
 }
 function render(a){
  account=a;
  for(const key of ['name','phone','telegram','country'])profile.elements.namedItem(key).value=a[key]||'';
  $('account-email').textContent=a.email+(a.email_verified?' · Verificado':' · Não verificado');
  $('account-email-note').textContent=a.email_verified?'O e-mail principal foi confirmado pelo Google.':'Para confirmar o e-mail principal, vincule sua conta Google. A confirmação por código de e-mail ainda não está disponível.';
  $('account-identities').replaceChildren();
  for(const i of a.identities){const row=document.createElement('div');row.className='account-identity';const label=document.createElement('strong');label.textContent=i.provider==='google'?'Google':'E-mail e senha';const text=document.createElement('span');text.textContent=i.email;row.append(label,text);$('account-identities').append(row);}
  const manual=a.identities.find(i=>i.provider==='manual');
  $('account-email-update').hidden=!a.identities.some(i=>i.provider==='google');password.hidden=!manual;$('account-link').hidden=a.identities.length!==1;
  if(manual)link.elements.email.value=manual.email;
 }
 async function show(){auth.style.display='none';main.hidden=false;try{render((await request()).account);document.dispatchEvent(new Event('authchange'));}catch(e){status(e.message);}}
 const login=()=>session.login({onSuccess:show,onError:message=>{const p=auth.querySelector('p');p.textContent=message;}});
 $('account-login-google').onclick=login;
 if(session.restore())void show();else void login();
 profile.onsubmit=async e=>{e.preventDefault();try{render((await request('','PUT',Object.fromEntries(new FormData(profile)))).account);status('Informações atualizadas.');}catch(e){status(e.message);}};
 link.onsubmit=async e=>{e.preventDefault();try{
  await session.linkGoogle($('account-google-link'),async proof=>{
   const data=Object.fromEntries(new FormData(link));link.elements.password.value='';$('account-google-link').replaceChildren();
   try{render((await request('/link','POST',{...data,...proof})).account);status('Contas vinculadas. Seus pedidos estão reunidos.');}catch(e){status(e.message);}
  });status('Confirme sua conta Google para concluir.');
 }catch(e){status(e.message);}};
 $('account-email-update').onclick=async()=>{try{await session.linkGoogle($('account-email-google'),async proof=>{ $('account-email-google').replaceChildren();try{render((await request('/email','POST',proof)).account);status('E-mail Google confirmado e atualizado.');}catch(e){status(e.message);}});status('Confirme sua conta Google vinculada.');}catch(e){status(e.message);}};
 password.onsubmit=async e=>{e.preventDefault();const data=Object.fromEntries(new FormData(password));password.reset();try{await request('/password','POST',data);status('Senha alterada. Outras sessões foram encerradas.');}catch(e){status(e.message);}};
 $('account-revoke').onclick=async ()=>{if(!confirm('Encerrar todas as outras sessões desta conta?'))return;try{await request('/sessions/revoke','POST',{});status('Outras sessões encerradas.');}catch(e){status(e.message);}};
})();
