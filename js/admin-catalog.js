const AdminCatalog=(()=>{
 const base='/api/owner/admin/catalog', $=id=>document.getElementById(id), esc=v=>Utils.escapeHtml(String(v??''));
 let page=1,total=1,game=null;
 const kickoff=g=>{try{const m=JSON.parse(g.metadata);return m.kickoff_excel||m.kickoff_api||g.date}catch{return g.date}};
 async function api(path='',options={}){const r=await admFetch(base+path,options),d=await r.json();if(!r.ok)throw Error(d.error||'Não foi possível carregar o acervo.');return d;}
 function message(s){$('cat-message').textContent=s;}
 async function load(p=1){
  page=p;game=null;$('cat-editor').hidden=true;$('cat-list').hidden=false;message('Carregando…');
  try{const q=new URLSearchParams({page,max_items:20,q:$('cat-search').value}),d=await api('?'+q);total=d.pagination.total_pages;
   $('cat-results').innerHTML=d.data.map(g=>'<button type="button" class="action-btn btn-ghost" style="display:block;width:100%;text-align:left;white-space:normal;padding:15px;margin-bottom:8px" data-game="'+esc(g.id)+'"><strong>'+esc(g.home)+' '+esc(g.home_goals)+' × '+esc(g.away_goals)+' '+esc(g.away)+'</strong><br>'+esc(Utils.formatMatchDate(kickoff(g)))+' · '+esc(g.competition)+'<br>'+g.sources.filter(s=>s.active).length+' disponíveis / '+g.sources.length+' fontes</button>').join('')||'Nenhum jogo encontrado.';
   $('cat-results').querySelectorAll('[data-game]').forEach(b=>b.onclick=()=>open(b.dataset.game));
   $('cat-prev').disabled=page<=1;$('cat-next').disabled=page>=total;
   message(d.pagination.total_items+' jogos · Página '+page+' de '+total);
  }catch(e){message(e.message);}
 }
 async function open(id){
  message('Carregando jogo…');
  try{const d=await api('/'+encodeURIComponent(id));game=d.game;$('cat-list').hidden=true;$('cat-editor').hidden=false;
   $('cat-title').textContent=game.home+' '+(game.home_goals??'')+' × '+(game.away_goals??'')+' '+game.away;
   $('cat-subtitle').textContent=Utils.formatMatchDate(kickoff(game))+' · '+game.competition+' · '+game.phase;
   let meta={};try{meta=JSON.parse(game.metadata)}catch{}
   $('cat-external').value=meta.external_id||'';message(meta.external_id?'Informações cruzadas com a API.':'Jogo próprio · informações da planilha.');
   $('cat-sources').innerHTML='';
   d.sources.forEach(s=>form(s));form({active:0});
  }catch(e){message(e.message);}
 }
 function form(s){
  const f=document.createElement('form');f.className='mp-settings-card';f.style.cssText='margin:12px 0;padding:18px;border-radius:14px;background:rgba(128,128,128,.1)';
  const fields=[['station','Emissora / fonte'],['origin','Origem'],['commentary','Narração'],['quality','Qualidade'],['audio','Áudio'],['duration','Duração'],['file_size','Tamanho (bytes)'],['bitrate','Bitrate'],['notes','Observações'],['storage','Armazenamento (privado)'],['private_url','Link de download (privado)']];
  f.innerHTML='<h3>'+esc(s.id?'Fonte '+s.id:'Adicionar fonte')+'</h3>'+fields.map(([k,label])=>'<label style="display:block;margin:10px 0">'+label+'<input class="action-btn btn-ghost" style="display:block;width:100%;text-align:left;margin-top:5px" name="'+k+'" value="'+esc(s[k])+'" '+(k==='station'?'required':'')+'></label>').join('')+'<label><input type="checkbox" name="active" '+(s.active?'checked':'')+'> Disponível no acervo</label><br><button class="action-btn btn-primary" style="margin-top:12px" type="submit">Salvar fonte</button>';
  f.onsubmit=async e=>{e.preventDefault();const b=f.querySelector('button');b.disabled=true;try{const x=Object.fromEntries(new FormData(f));x.id=s.id;x.active=f.elements.active.checked;await api('/'+game.id+'/sources',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(x)});await open(game.id);message('Fonte salva.');}catch(e){message(e.message);}finally{b.disabled=false;}};
  $('cat-sources').appendChild(f);
 }
 async function enrich(){
  if(!game)return;const b=$('cat-enrich');b.disabled=true;message('Consultando API de informações…');
  try{await api('/'+game.id+'/enrich',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({external_id:$('cat-external').value})});await open(game.id);message('Informações cruzadas. Fontes próprias preservadas.');}
  catch(e){message(e.message);}finally{b.disabled=false;}
 }
 document.addEventListener('DOMContentLoaded',()=>{
  $('cat-filter').onsubmit=e=>{e.preventDefault();load(1);};
  $('cat-prev').onclick=()=>load(page-1);$('cat-next').onclick=()=>load(page+1);$('cat-back').onclick=()=>load(page);$('cat-enrich').onclick=enrich;
 });
 return {load,open};
})();
