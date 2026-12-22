const AdminCatalog=(()=>{
 const base='/api/owner/admin/catalog', $=id=>document.getElementById(id), esc=v=>Utils.escapeHtml(String(v??''));
 let page=1,total=1,game=null,editing=null;
 const kickoff=g=>{try{const m=JSON.parse(g.metadata);return m.kickoff_excel||m.kickoff_api||g.date}catch{return g.date}};

 const metaOf=g=>{try{return JSON.parse(g.metadata)||{}}catch{return {}}};
 const norm=v=>String(v??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
 const localTeams=Object.fromEntries(['brasil','argentina','espanha','atletico-mg','athletico','bahia','botafogo','chapecoense','corinthians','coritiba','cruzeiro','flamengo','fluminense','gremio','internacional','mirassol','palmeiras','red_bull_bragantino','remo','santos','são_paulo','vasco','vitoria'].map(n=>[norm(n),'/teams_logos/'+encodeURIComponent(n)+'.svg']));
 localTeams.rbbragantino=localTeams.redbullbragantino;
 const logoUrl=v=>{try{const u=new URL(String(v||''),location.origin);if(u.protocol!=='https:'||u.username||u.password||!v)return '';if(u.origin===location.origin&&!/^\/(?:teams_logos|competition_logos|channel_logos)\//.test(u.pathname))return '';return u.href;}catch{return '';}};
 const initials=n=>String(n||'').trim().split(/[\s-]+/).filter(Boolean).slice(0,2).map(x=>x[0]).join('').toUpperCase()||'–';
 function crest(name,url,kind='team'){
  const src=logoUrl(url),fallback=kind==='team'?initials(name):kind==='competition'?'🏆':'TV';
  return '<span class="cat-crest cat-crest-'+kind+'"><span aria-hidden="true">'+esc(fallback)+'</span>'+(src?'<img src="'+esc(src)+'" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">':'')+'</span>';
 }
 function logos(root){root.querySelectorAll('.cat-crest img').forEach(i=>{const failed=()=>i.remove(),loaded=()=>i.parentElement?.classList.add('cat-has-logo');i.addEventListener('error',failed,{once:true});i.addEventListener('load',loaded,{once:true});if(i.complete){if(!i.naturalWidth)failed();else loaded();}});}
 const amount=n=>Number.isSafeInteger(n)&&n>0?new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(n/100):'';
 const available=ss=>ss.filter(s=>s.active).length;
 const sourceLabel=ss=>{const n=ss.length,a=available(ss);return '<span class="cat-status '+(a?'cat-positive':'cat-muted')+'"><i></i>'+a+' de '+n+' '+(n===1?'fonte disponível':'fontes disponíveis')+'</span>';};
 function matchMarkup(g,ss,hero=false){
  const m=metaOf(g),team=(name,goals,logo,win)=>'<span class="cat-team '+(win?'cat-winner':'')+'">'+crest(name,logo||localTeams[norm(name)])+'<span class="cat-team-name">'+esc(name)+'</span><span class="cat-score">'+esc(goals??'–')+'</span></span>';
  const scored=g.home_goals!=null&&g.away_goals!=null,homeWin=scored&&Number(g.home_goals)>Number(g.away_goals),awayWin=scored&&Number(g.away_goals)>Number(g.home_goals);
  const names=[...new Set(ss.map(s=>s.station).filter(Boolean))],p=amount(m.price_cents),custom=ss.some(s=>amount(m.source_prices?.[s.id]));
  return '<span class="cat-match-head">'+crest(g.competition,m.competition_logo,'competition')+'<span class="cat-competition"><strong>'+esc(g.competition||'Campeonato não informado')+'</strong><span>'+esc(g.phase||'')+(g.phase?' · ':'')+esc(Utils.formatMatchDate(kickoff(g)))+'</span></span>'+(!hero?'<span class="cat-chevron" aria-hidden="true">›</span>':'')+'</span>'
    +'<span class="cat-teams">'+team(g.home,g.home_goals,m.home_logo,homeWin)+team(g.away,g.away_goals,m.away_logo,awayWin)+'</span>'
    +'<span class="cat-match-foot">'+sourceLabel(ss)+'<span class="cat-match-price">'+esc(custom?'Preço por fonte':p||'Valor padrão')+'</span></span>'
    +(names.length?'<span class="cat-stations">'+esc(names.join(' · '))+'</span>':'');
 }
 function sourceSummary(s,m){
  const key=norm(s.station)+(norm(s.station)==='sportv'&&/4k/i.test(s.quality||'')?'4k':'');
  const p=amount(m.source_prices?.[s.id]),inherited=amount(m.price_cents);
  return crest(s.station,m.station_logos?.[key]||m.station_logos?.[norm(s.station)],'station')+'<span class="cat-source-title"><strong>'+esc(s.station||'Fonte sem emissora')+'</strong><span>'+esc([s.quality,s.audio,s.duration].filter(Boolean).join(' · ')||'Dados técnicos não informados')+'</span></span>'
  +'<span class="cat-source-aside"><span class="cat-status '+(s.active?'cat-positive':'cat-muted')+'"><i></i>'+(s.active?'Disponível':'Indisponível')+'</span><span>'+esc(p||inherited||'Valor padrão')+'</span></span><span class="cat-expand" aria-hidden="true">⌄</span>';
 }
 const openSections=new Set();
 function group(title,parent,key,markup='',defaultOpen=false){
  const d=document.createElement('details');d.className='cat-group';d.dataset.section=key;d.open=openSections.has(key)||defaultOpen;
  const summary=document.createElement('summary');summary.innerHTML=markup||'<strong>'+esc(title)+'</strong><span class="cat-expand" aria-hidden="true">⌄</span>';d.append(summary);
  const content=document.createElement('div');content.className='cat-group-body';d.append(content);parent.append(d);
  d.addEventListener('toggle',()=>{if(!d.isConnected)return;if(!d.open&&editing instanceof HTMLElement&&d.contains(editing)){d.open=true;return;}if(d.open)openSections.add(key);else openSections.delete(key);});
  return content;
 }
 async function api(path='',options={}){const r=await admFetch(base+path,options),d=await r.json();if(!r.ok)throw Error(d.error||'Não foi possível carregar o acervo.');return d;}
 function message(s){$('cat-message').textContent=s;}
 async function load(p=1){
  page=p;game=null;editing=null;openSections.clear();$('cat-editor').hidden=true;$('cat-list').hidden=false;message('Carregando…');
  try{const q=new URLSearchParams({page,max_items:20,q:$('cat-search').value}),d=await api('?'+q);total=d.pagination.total_pages;
   $('cat-results').innerHTML=d.data.map(g=>'<button type="button" class="cat-match" data-game="'+esc(g.id)+'">'+matchMarkup(g,g.sources||[])+'</button>').join('')||'<p class="cat-empty">Nenhum jogo encontrado.</p>';logos($('cat-results'));
   $('cat-results').querySelectorAll('[data-game]').forEach(b=>b.onclick=()=>open(b.dataset.game));
   $('cat-prev').disabled=page<=1;$('cat-next').disabled=page>=total;
   message(d.pagination.total_items+' jogos');$('cat-page').textContent=page+' de '+total;
  }catch(e){message(e.message);}
 }
 async function open(id){
  message('Carregando jogo…');
  try{const d=await api('/'+encodeURIComponent(id));const isDifferent=game?.id!==d.game.id;if(isDifferent)openSections.clear();game=d.game;editing=null;$('cat-list').hidden=true;$('cat-editor').hidden=false;
   const meta=metaOf(game);$('cat-match-detail').innerHTML=matchMarkup(game,d.sources||[],true);logos($('cat-match-detail'));
   message(meta.external_id?'Informações cruzadas com a API.':'Dados da planilha.');
   const box=$('cat-sources');box.replaceChildren();
   const g=group('Informações do jogo',box,'match');
   for(const [key,label,type] of [['home','Mandante'],['away','Visitante'],['home_goals','Gols do mandante','number'],['away_goals','Gols do visitante','number'],['competition','Campeonato'],['phase','Fase / rodada'],['date','Data','date']]){
    field(g,label,game[key],type,v=>save('',{field:key,value:type==='number'?(v===''?null:Number(v)):v}),true);
   }
   const pricing=group('Preço do jogo · Pix',box,'price','<strong>Preço do jogo · Pix</strong><span class="cat-group-value">'+esc(amount(meta.price_cents)||'Valor padrão')+'</span><span class="cat-expand" aria-hidden="true">⌄</span>');
   field(pricing,'Valor individual (R$)',decimal(meta.price_cents),'price',v=>save('',{field:'price_cents',value:price(v)}));
   note(pricing,'Vazio: usa o valor por usuário ou valor base do Mercado Pago. Uma fonte com preço próprio tem prioridade.');
   const apiCard=group('Associação esportiva',box,'api','<strong>Associação esportiva</strong><span class="cat-group-value">'+(meta.external_id?'Associado':'Sem associação')+'</span><span class="cat-expand" aria-hidden="true">⌄</span>');
   field(apiCard,'ID na API de informações',meta.external_id||'','text',async v=>{await api('/'+game.id+'/enrich',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({external_id:v})});});
   note(apiCard,'Salvar o ID consulta a API. Alterar os dados de identificação do jogo remove a associação anterior.');
   const automatic=button('Cruzar automaticamente','btn-ghost');automatic.onclick=()=>enrich();apiCard.append(automatic);
   const sh=document.createElement('h3');sh.className='cat-sources-heading';sh.textContent='Fontes · '+d.sources.length;box.append(sh);
   d.sources.forEach(s=>form(s,meta));logos(box);
   const add=button('+ Adicionar fonte','btn-primary');add.style.margin='12px 0';add.onclick=()=>{if(editing){message('Salve ou cancele a edição atual.');return;}add.remove();form({},meta,true);};box.append(add);if(isDifferent)$('cat-back').scrollIntoView({block:'start'});
  }catch(e){message(e.message);}
 }
 const specs=[['station','Emissora / fonte'],['origin','Origem'],['commentary','Narração'],['quality','Qualidade'],['audio','Áudio'],['duration','Duração'],['file_size','Tamanho (bytes)','number'],['bitrate','Bitrate'],['notes','Observações'],['storage','Armazenamento (privado)'],['private_url','Link de download (privado)'],['active','Disponível no acervo','checkbox']];
 const decimal=n=>Number.isSafeInteger(n)?(n/100).toFixed(2).replace('.',','):'';
 function price(v){v=String(v).trim();if(!v)return null;if(!/^\d{1,7}([,.]\d{1,2})?$/.test(v))throw Error('Use um valor como 10,50.');const n=Math.round(Number(v.replace(',','.'))*100);if(n<1||n>100000000)throw Error('Informe um preço positivo até R$ 1.000.000,00.');return n;}
 function button(label,kind='btn-ghost'){const b=document.createElement('button');b.type='button';b.className='action-btn '+kind;b.textContent=label;return b;}
 function card(title,parent){const c=document.createElement('section');c.className='mp-settings-card cat-card';const h=document.createElement('h3');h.textContent=title;c.append(h);parent.append(c);return c;}
 function note(c,v){const p=document.createElement('p');p.className='cat-note';p.textContent=v;c.append(p);}
 async function save(path,x){await api('/'+game.id+path,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify(x)});}
 function inputFor(type,value){
  const i=document.createElement('input');i.type=type==='price'?'text':type||'text';if(type==='price'){i.inputMode='decimal';i.placeholder='Herdar valor';}
  if(type==='number'){i.min='0';i.step='1';}
  if(type==='checkbox')i.checked=!!value;else i.value=value??'';return i;
 }
 function field(c,label,value,type,commit,identity=false){
  const row=document.createElement('div');row.className='cat-field';
  const l=document.createElement('label');l.textContent=label;
  const controls=document.createElement('div');controls.className='cat-field-controls';
  const i=inputFor(type,value);i.disabled=true;i.setAttribute('aria-label',label);
  const pencil=button('');pencil.classList.add('cat-pencil');pencil.setAttribute('aria-label','Editar '+label);pencil.title='Editar '+label;
  pencil.innerHTML='<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L9 17l-4 1 1-4Z"/></svg>';
  const ok=button('Salvar','btn-primary'),cancel=button('Cancelar');ok.hidden=cancel.hidden=true;
  const actions=document.createElement('div');actions.className='cat-field-actions';actions.append(cancel,ok);
  controls.append(i,pencil);row.append(l,controls,actions);c.append(row);
  const valueNow=()=>type==='checkbox'?i.checked:i.value;
  pencil.onclick=()=>{if(editing){message('Salve ou cancele a edição atual.');return;}editing=row;i.disabled=false;pencil.hidden=true;ok.hidden=cancel.hidden=false;row.classList.add('editing');i.focus();};
  cancel.onclick=()=>{if(type==='checkbox')i.checked=!!value;else i.value=value??'';i.disabled=true;pencil.hidden=false;ok.hidden=cancel.hidden=true;editing=null;row.classList.remove('editing');};
  ok.onclick=async()=>{if(identity&&String(valueNow())!==String(value??'')&&['Mandante','Visitante','Gols do mandante','Gols do visitante','Campeonato','Data'].includes(label)&&!confirm('Alterar este campo desvincula as estatísticas associadas. Continuar?'))return;
   ok.disabled=cancel.disabled=i.disabled=true;try{await commit(valueNow());await open(game.id);message('Campo salvo.');}catch(e){message(e.message);ok.disabled=cancel.disabled=i.disabled=false;}};
  i.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();ok.click();}if(e.key==='Escape')cancel.click();});
 }
 function form(s,meta,isNew=false){
  const c=isNew?card('Nova fonte',$('cat-sources')):group('', $('cat-sources'),'source:'+s.id,sourceSummary(s,meta));
  if(!isNew){
   note(c,'ID da fonte: '+s.id);
   for(const [k,label,type] of specs)field(c,label,s[k],type,v=>save('/sources',{id:s.id,field:k,value:type==='number'?(v===''?null:Number(v)):v}));
   field(c,'Preço da fonte (R$)',decimal(meta.source_prices?.[s.id]),'price',v=>save('/sources',{id:s.id,field:'price_cents',value:price(v)}));
   note(c,'Vazio: herda o preço do jogo ou o valor padrão.');return;
  }
  editing=c;
  const f=document.createElement('form');c.append(f);
  for(const [k,label,type] of [...specs,['price_cents','Preço da fonte (R$)','price']]){
   const l=document.createElement('label');l.className='cat-field';l.textContent=label;const i=inputFor(type,s[k]);i.name=k;i.required=k==='station';l.append(i);f.append(l);
  }
  const b=button('Salvar fonte','btn-primary');b.type='submit';const cancel=button('Cancelar');cancel.onclick=()=>open(game.id);f.append(cancel,b);
  f.onsubmit=async e=>{e.preventDefault();b.disabled=true;try{const x=Object.fromEntries(new FormData(f));x.active=f.elements.active.checked;x.price_cents=price(x.price_cents);await api('/'+game.id+'/sources',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(x)});await open(game.id);message('Fonte salva.');}catch(e){message(e.message);}finally{b.disabled=false;}};
 }
 async function enrich(){
  if(!game||editing)return;const id=game.id;editing=true;message('Consultando API de informações…');
  try{await api('/'+game.id+'/enrich',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({external_id:''})});await open(game.id);message('Informações cruzadas. Fontes próprias preservadas.');}
  catch(e){message(e.message);}finally{editing=null;}
 }
 document.addEventListener('DOMContentLoaded',()=>{
  $('cat-filter').onsubmit=e=>{e.preventDefault();load(1);};
  $('cat-prev').onclick=()=>load(page-1);$('cat-next').onclick=()=>load(page+1);$('cat-back').onclick=()=>{if(!editing||confirm('Descartar a edição atual?'))load(page);};
 });
 return {load,open};
})();

