const AdminUsers=(()=>{
 const $=id=>document.getElementById(id),base='/api/owner/admin/users';let page=0,generation=0;
 const el=(tag,value,cls)=>{const e=document.createElement(tag);e.textContent=value;if(cls)e.className=cls;return e;};
 async function request(path='',options={}){const r=await admFetch(base+path,options);const data=await r.json();if(!r.ok)throw Error(data.error||'Não foi possível carregar usuários.');return data;}
 const status=s=>{$('users-status').textContent=s;};
 async function load(reset=true){
  if(reset)page=0;const version=++generation;status('Carregando...');$('users-detail').replaceChildren();
  try{const data=await request('?q='+encodeURIComponent($('users-query').value)+'&page='+page);if(version!==generation)return;
   $('users-list').replaceChildren();for(const u of data.users){
    const b=el('button',u.name+' · '+u.email+' · '+u.orders+' pedido(s)'+(u.blocked?' · Bloqueado':''),'button');b.type='button';b.style.cssText='text-align:left;white-space:normal;overflow-wrap:anywhere';b.onclick=()=>detail(u.id);$('users-list').append(b);}
   $('users-prev').disabled=page===0;$('users-next').disabled=!data.more;status(data.users.length?'Página '+(page+1):'Nenhum usuário encontrado.');
  }catch(e){if(version===generation)status(e.message);}
 }
 async function detail(id){
  const version=++generation;status('Carregando conta...');
  try{const {account:a,orders}=await request('/detail?id='+encodeURIComponent(id));if(version!==generation)return;const root=$('users-detail');root.replaceChildren(el('h3',a.name),el('p',a.email+(a.email_verified?' · Verificado':' · Não verificado')));
   for(const [label,key] of [['WhatsApp / telefone','phone'],['Telegram','telegram'],['País','country']])root.append(el('p',label+': '+(a[key]||'Não informado')));
   for(const i of a.identities)root.append(el('p',(i.provider==='google'?'Google':i.provider==='microsoft'?'Microsoft':'E-mail e senha')+': '+i.email));
   const block=el('button',a.blocked?'Desbloquear conta':'Bloquear conta','button');block.type='button';block.onclick=async()=>{if(!confirm(block.textContent+'?'))return;try{await request('/block',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({id,blocked:!a.blocked})});await load(false);await detail(id);}catch(e){status(e.message);}};root.append(block);
   const pricing=el('button','Valores por usuário','button');pricing.type='button';pricing.onclick=()=>{switchPanel('user-pricing');$('up-email').value=a.identities.find(i=>i.provider==='google')?.email||a.email;$('up-email').dispatchEvent(new Event('change'));};root.append(pricing);
   root.append(el('h3','Pedidos recentes'));for(const o of orders){const b=el('button',o.id+' · '+(o.status||'')+' · '+(o.payment||'') ,'button');b.type='button';b.style.cssText='display:block;white-space:normal;overflow-wrap:anywhere;margin:8px 0';b.onclick=()=>{switchPanel('orders');openOrder(o.id);};root.append(b);}
   status('');
  }catch(e){if(version===generation)status(e.message);}
 }
 $('users-search').onsubmit=e=>{e.preventDefault();load();};$('users-prev').onclick=()=>{if(page>0){page--;load(false);}};$('users-next').onclick=()=>{page++;load(false);};
 return {load};
})();
