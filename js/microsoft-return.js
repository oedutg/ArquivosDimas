(async()=>{
 const q=new URLSearchParams(location.search),result=q.get('result');
 let next='/account.html';
 try{const value=q.get('next')||next,u=new URL(value,location.origin);if(value.startsWith('/')&&!value.startsWith('//')&&!value.includes('\\')&&u.origin===location.origin&&!/^\/(api|admin|microsoft-return)(?:[./]|$)/i.test(u.pathname))next=u.pathname+u.search+u.hash;}catch{}
 try{
  if(result==='link'){
   const res=await fetch('/api/owner/site/microsoft/finish',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:'{}'});
   location.replace('/account.html?microsoft='+ (res.ok?'linked':'error'));return;
  }
  if(result==='login'){
   const res=await fetch('/api/owner/site/session',{credentials:'same-origin',cache:'no-store'});if(!res.ok)throw Error('Sessão indisponível');
   const data=await res.json();if(data.user?.provider!=='microsoft')throw Error('Sessão inválida');
   try{localStorage.setItem('sa_site_profile_v1',JSON.stringify({user:data.user,expiresAt:data.expiresAt}));}catch{}
   location.replace(next);return;
  }
 }catch{}
 const url=new URL(next,location.origin);url.searchParams.set('oauth_error','microsoft');location.replace(url.pathname+url.search+url.hash);
})();
