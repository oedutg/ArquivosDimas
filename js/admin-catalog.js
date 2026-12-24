const AdminCatalog=(()=>{
 const base='/api/owner/admin/catalog', $=id=>document.getElementById(id), esc=v=>Utils.escapeHtml(String(v??''));
 let page=1,total=1,game=null,editing=null;
 const kickoff=g=>{try{const m=JSON.parse(g.metadata);return m.kickoff_excel||m.kickoff_api||g.date}catch{return g.date}};

 const metaOf=g=>{try{return JSON.parse(g.metadata)||{}}catch{return {}}};
 const sportLabels={football:'Futebol',multisport:'Outros esportes',motor:'Automobilismo'};
 const norm=v=>String(v??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
 const localTeams=Object.fromEntries(['brasil','argentina','espanha','atletico-mg','athletico','bahia','botafogo','chapecoense','corinthians','coritiba','cruzeiro','flamengo','fluminense','gremio','internacional','mirassol','palmeiras','red_bull_bragantino','remo','santos','são_paulo','vasco','vitoria'].map(n=>[norm(n),'/teams_logos/'+encodeURIComponent(n)+'.svg']));
 localTeams.rbbragantino=localTeams.redbullbragantino;
 const stationLogo=(s,m)=>m.source_logo_overrides?.[s.id]||(norm(s.station)==='fanatiz'?'/channel_logos/fanatiz.svg':'')||m.station_logos?.[norm(s.station)+(norm(s.station)==='sportv'&&/4k/i.test(s.quality||'')?'4k':'')]||m.station_logos?.[norm(s.station)]||'';
 const logoFields=[['home_logo_url','Logo do mandante (URL)','home'],['away_logo_url','Logo do visitante (URL)','away'],['competition_logo_url','Logo do campeonato (URL)','competition']];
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
  if(g.sport==='motor'){const n=eventsOf(g,m).length;return '<span class="cat-match-head">'+crest(g.competition,m.custom_logos?.competition||m.competition_logo,'competition')+'<span class="cat-competition"><strong>'+esc(g.competition)+'</strong><span>'+esc(Utils.formatMatchDate(kickoff(g)))+'</span></span></span><span class="cat-teams"><strong>'+esc(g.phase||g.home)+'</strong><span>'+n+' '+(n===1?'evento':'eventos')+'</span></span><span class="cat-match-foot">'+sourceLabel(ss)+'<span class="cat-match-price">'+esc(amount(m.price_cents)||'Valor padrão')+'</span></span>';}
  if(g.sport&&g.sport!=='football')return '<span class="cat-match-head">'+crest(g.competition,m.custom_logos?.competition||m.competition_logo,'competition')+'<span class="cat-competition"><strong>'+esc(g.competition)+'</strong><span>'+esc(sportLabels[g.sport]+' · '+Utils.formatMatchDate(kickoff(g)))+'</span></span></span><span class="cat-teams"><strong>'+esc(g.home)+'</strong>'+ (g.phase?'<span>'+esc(g.phase)+'</span>':'')+'</span><span class="cat-match-foot">'+sourceLabel(ss)+'<span class="cat-match-price">'+esc(amount(m.price_cents)||'Valor padrão')+'</span></span>';
  const scored=g.home_goals!=null&&g.away_goals!=null,homeWin=scored&&Number(g.home_goals)>Number(g.away_goals),awayWin=scored&&Number(g.away_goals)>Number(g.home_goals);
  const names=[...new Set(ss.map(s=>s.station).filter(Boolean))],p=amount(m.price_cents),custom=ss.some(s=>amount(m.source_prices?.[s.id]));
  return '<span class="cat-match-head">'+crest(g.competition,m.custom_logos?.competition||m.competition_logo,'competition')+'<span class="cat-competition"><strong>'+esc(g.competition||'Campeonato não informado')+'</strong><span>'+esc(g.phase||'')+(g.phase?' · ':'')+esc(Utils.formatMatchDate(kickoff(g)))+'</span></span>'+(!hero?'<span class="cat-chevron" aria-hidden="true">›</span>':'')+'</span>'
    +'<span class="cat-teams">'+team(g.home,g.home_goals,m.custom_logos?.home||m.home_logo,homeWin)+team(g.away,g.away_goals,m.custom_logos?.away||m.away_logo,awayWin)+'</span>'
    +'<span class="cat-match-foot">'+sourceLabel(ss)+'<span class="cat-match-price">'+esc(custom?'Preço por fonte':p||'Valor padrão')+'</span></span>'
    +(names.length?'<span class="cat-stations">'+esc(names.join(' · '))+'</span>':'');
 }
 function sourceSummary(s,m){
  const p=amount(m.source_prices?.[s.id]),inherited=amount(m.price_cents);
  return crest(s.station,stationLogo(s,m),'station')+'<span class="cat-source-title"><strong>'+esc(s.station||'Fonte sem emissora')+'</strong><span>'+esc([s.public_id!=null?'ID '+s.public_id:'',s.origin?Utils.sourceType({origem:s.origin}):'',s.quality,s.audio,s.duration].filter(Boolean).join(' · ')||'Dados técnicos não informados')+'</span></span>'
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
 async function api(path='',options={}){const r=await admFetch(base+path,options),d=await r.json();if(!r.ok)throw Object.assign(Error(d.error||'Não foi possível carregar o acervo.'),{existing_id:d.existing_id});return d;}
 function message(s){$('cat-message').textContent=s;}
 async function load(p=1){
  page=p;game=null;editing=null;openSections.clear();$('cat-editor').hidden=true;$('cat-create').hidden=true;$('cat-list').hidden=false;message('Carregando…');
  try{const q=new URLSearchParams({page,max_items:20,q:$('cat-search').value,sport:$('cat-sport-filter').value}),d=await api('?'+q);total=d.pagination.total_pages;
   const sport=$('cat-sport-filter').value;
   $('cat-add-game').textContent=sport==='motor'?'+ Adicionar grupo':'+ Adicionar evento';
   if(sport==='motor') renderMotorList(d.data);
   else{$('cat-results').innerHTML=d.data.map(g=>'<button type="button" class="cat-match" data-game="'+esc(g.id)+'">'+matchMarkup(g,g.sources||[])+'</button>').join('')||'<p class="cat-empty">Nenhum jogo encontrado.</p>';logos($('cat-results'));
   $('cat-results').querySelectorAll('[data-game]').forEach(b=>b.onclick=()=>open(b.dataset.game));}
   $('cat-prev').disabled=page<=1;$('cat-next').disabled=page>=total;
   message(d.pagination.total_items+' eventos');$('cat-page').textContent=page+' de '+total;
  }catch(e){message(e.message);}
 }
 function renderMotorList(items){
  const root=$('cat-results');root.replaceChildren();
  if(!items.length){root.innerHTML='<p class="cat-empty">Nenhum grupo encontrado.</p>';return;}
  const groups=new Map();
  for(const g of items){const key=g.competition||'Sem campeonato';if(!groups.has(key))groups.set(key,[]);groups.get(key).push(g);}
  for(const [name,list] of groups){
   const body=group(name+' · '+list.length+(list.length===1?' grupo':' grupos'),root,'list:'+name,'',true);
   for(const g of list){const b=document.createElement('button');b.type='button';b.className='cat-match';b.innerHTML=matchMarkup(g,g.sources||[]);b.onclick=()=>open(g.id);body.append(b);}
  }
  logos(root);
 }
 const eventsOf=(g,meta)=>{const raw=Array.isArray(g.events)?g.events:(Array.isArray(meta.events)?meta.events:[]);return raw.map(e=>({name:e.name||e.event_type||e.title||'',date:String(e.date||e.utcDate||'').slice(0,10),station:typeof e.station==='string'?e.station:(e.station?.name||''),commentary:e.commentary||e.station?.commentary||'',origin:e.origin||e.station?.source_type||'',type:e.type||'',quality:e.quality||e.technical_details?.video_quality||'',audio:e.audio||e.technical_details?.audio_format||'',duration:e.duration||e.technical_details?.duration||'',bitrate:e.bitrate||e.technical_details?.video_bitrate||'',file_size:e.file_size??e.technical_details?.file_size??'',notes:e.notes||e.additional_info||'',active:e.active===true||e.active===1||e.available===true}));};
 const eventInfoFields=[['name','Nome do evento'],['date','Data','date'],['station','Emissora'],['commentary','Narração'],['origin','Origem'],['type','Tipo'],['quality','Qualidade'],['audio','Áudio'],['duration','Duração'],['bitrate','Bitrate'],['file_size','Tamanho (bytes)','number'],['notes','Observações'],['active','Disponível no acervo','checkbox']];
 function renderMotorEvents(box,events){
  const c=group('Eventos do grupo',box,'motor-events','<strong>Eventos do grupo</strong><span class="cat-group-value">'+events.length+'</span><span class="cat-expand" aria-hidden="true">⌄</span>',true);
  note(c,'O grupo é a etapa, como o GP do Brasil. Cada evento de dentro, como Classificatória ou Corrida, tem a própria informação.');
  events.forEach((ev,i)=>{
   const body=group(ev.name||('Evento '+(i+1)),c,'motor-event:'+i,'<strong>'+esc(ev.name||('Evento '+(i+1)))+'</strong><span class="cat-group-value">'+esc(ev.date||'')+'</span><span class="cat-expand" aria-hidden="true">⌄</span>',false);
   for(const [key,label,type] of eventInfoFields)field(body,label,ev[key]||'',type||'text',async v=>{const next=events.map((e,j)=>j===i?{...e,[key]:v}:e);await save('',{field:'events',value:next});});
   const rm=button('Remover evento');rm.onclick=async()=>{if(editing){message('Salve ou cancele a edição atual.');return;}if(!confirm('Remover este evento do grupo?'))return;await save('',{field:'events',value:events.filter((_,j)=>j!==i)});await open(game.id);message('Evento removido.');};
   body.append(rm);
  });
  const add=button('+ Adicionar evento','btn-primary');add.onclick=async()=>{if(editing){message('Salve ou cancele a edição atual.');return;}await save('',{field:'events',value:[...events,{name:'Novo evento',date:String(game.date||'').slice(0,10)}]});await open(game.id);message('Evento adicionado.');};
  c.append(add);
 }
 function deleteCurrent(){
  const del=button(game.sport==='motor'?'Excluir grupo':'Excluir evento','btn-danger');
  del.style.marginTop='12px';
  del.onclick=async()=>{if(editing){message('Salve ou cancele a edição atual.');return;}if(!confirm(game.sport==='motor'?'Excluir este grupo?':'Excluir este evento?'))return;editing=true;try{await api('/'+encodeURIComponent(game.id),{method:'DELETE'});await load(page);message('Excluído.');}catch(e){message(e.message);editing=null;}};
  $('cat-sources').append(del);
 }
 async function open(id){
  message('Carregando jogo…');
  try{const d=await api('/'+encodeURIComponent(id));const isDifferent=game?.id!==d.game.id;if(isDifferent)openSections.clear();game=d.game;editing=null;$('cat-list').hidden=true;$('cat-create').hidden=true;$('cat-editor').hidden=false;
   const meta=metaOf(game);$('cat-match-detail').innerHTML=matchMarkup(game,d.sources||[],true);logos($('cat-match-detail'));
   message(meta.external_id?'Informações cruzadas com a API.':meta.created_manually?'Cadastro manual.':'Dados da planilha.');
   const box=$('cat-sources');box.replaceChildren();
   const football=!game.sport||game.sport==='football';
   const motor=game.sport==='motor';
   const metaDate=v=>String(v||'').slice(0,10);
   const g=group(football?'Informações do jogo':motor?'Grupo · '+sportLabels.motor:'Informações do evento · '+sportLabels[game.sport],box,'match');
   const rows=football?[['home','Mandante'],['away','Visitante'],['home_goals','Gols do mandante','number'],['away_goals','Gols do visitante','number'],['competition','Campeonato'],['phase','Fase / rodada'],['date','Data','date']]
     :motor?[['competition','Série / campeonato'],['phase','Nome do grupo'],['date','Início','date'],['end_date','Fim','date']]
     :[['home','Nome do evento'],['competition','Campeonato / modalidade'],['phase','Etapa / fase'],['date','Data','date']];
   for(const [key,label,type] of rows){
    const value=key==='end_date'?metaDate(game.end_date||meta.end_date):type==='date'?metaDate(game[key]):game[key];
    field(g,label,value,type,v=>save('',{field:key,value:type==='number'?(v===''?null:Number(v)):v}),football);
   }
   for(const [k,label] of [['city','Cidade'],['region','Estado / região']])field(g,label,meta.location_override?.[k]||meta.location?.[k]||meta.details?.venue?.[k]||'','text',v=>save('',{field:k,value:v}));
   note(g,'Cidade e região podem ser corrigidas manualmente. Campo vazio restaura os dados da API, se existirem.');
   const lg=group('Logos da partida',box,'logos');
   for(const [key,label,kind] of logoFields.filter(x=>football||x[2]==='competition'))field(lg,label,meta.custom_logos?.[kind]||'','url',v=>save('',{field:key,value:v.trim()}));
   note(lg,'Use um link público HTTPS direto para a imagem. Campo vazio restaura a logo automática da partida.');
   galleryEditor(box,d.images||[],game.id);
   const pricing=group('Preço do jogo · Pix',box,'price','<strong>Preço do jogo · Pix</strong><span class="cat-group-value">'+esc(amount(meta.price_cents)||'Valor padrão')+'</span><span class="cat-expand" aria-hidden="true">⌄</span>');
   field(pricing,'Valor individual (R$)',decimal(meta.price_cents),'price',v=>save('',{field:'price_cents',value:price(v)}));
   note(pricing,'Vazio: usa o valor por usuário ou valor base do Mercado Pago. Uma fonte com preço próprio tem prioridade.');
   if(football){const apiCard=group('Associação esportiva',box,'api','<strong>Associação esportiva</strong><span class="cat-group-value">'+(meta.external_id?'Associado':'Sem associação')+'</span><span class="cat-expand" aria-hidden="true">⌄</span>');
   field(apiCard,'ID na API de informações',meta.external_id||'','text',async v=>{await api('/'+game.id+'/enrich',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({external_id:v})});});
   note(apiCard,'Salvar o ID consulta a API. Alterar os dados de identificação do jogo remove a associação anterior.');
   const automatic=button('Cruzar automaticamente','btn-ghost');automatic.onclick=()=>enrich();apiCard.append(automatic);}
   const sh=document.createElement('h3');sh.className='cat-sources-heading';sh.textContent='Fontes · '+d.sources.length;box.append(sh);
   d.sources.forEach(s=>form(s,meta));logos(box);
   const add=button('+ Adicionar fonte','btn-primary');add.style.margin='12px 0';add.onclick=()=>{if(editing){message('Salve ou cancele a edição atual.');return;}add.remove();form({},meta,true);};box.append(add);
   if(motor)renderMotorEvents(box,eventsOf(game,meta));
   if(motor||game.sport==='multisport')deleteCurrent();
   if(isDifferent)$('cat-back').scrollIntoView({block:'start'});
  }catch(e){message(e.message);}
 }


 const directImg=v=>typeof v==='string'&&v.length<=1024&&/^https:\/\/(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}\/(?:[A-Za-z0-9._~%()+-]+\/)*[A-Za-z0-9._~%()+-]+\.(?:jpe?g|png|webp|gif|avif)(?:\?[A-Za-z0-9._~%()+&=,;:@\/-]*)?$/i.test(v)&&!v.split('/').some(x=>x==='.'||x==='..');
 function galleryEditor(box,images,id,source=null){
  images=(Array.isArray(images)?images:[]).filter(directImg);
  const title=source?'Imagens da transmissão':'Imagens da partida';
  const key=source?'source-gallery:'+source.id:'gallery';
  const c=group(title,box,key,'<strong>'+title+'</strong><span class="cat-group-value">'+images.length+' de 6</span><span class="cat-expand" aria-hidden="true">⌄</span>');
  note(c,source?'Links diretos HTTPS desta transmissão. Não usa a galeria geral nem imagens de outro canal. A primeira imagem é a capa.':'Adicione links diretos de imagens. A primeira imagem é a capa.');
  const feedback=document.createElement('p');feedback.className='cat-note';feedback.setAttribute('role','status');c.append(feedback);
  const path='/'+encodeURIComponent(id)+'/images';
  const saveImages=async order=>{if(editing){message('Salve ou cancele a edição atual.');return;}editing=c;c.querySelectorAll('button,input').forEach(x=>x.disabled=true);try{const payload=source?{source_id:source.id,images:order,expected:images}:{images:order,expected:images};await api(path,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});if(c.isConnected&&game?.id===id){await open(id);message(source?'Imagens da transmissão atualizadas.':'Imagens atualizadas.');}}catch(e){if(c.isConnected&&game?.id===id){await open(id);message(e.message);}}finally{if(editing===c)editing=null;}};
  const list=document.createElement('div');list.className='cat-image-list';c.append(list);
  images.forEach((url,index)=>{
   const row=document.createElement('div');row.className='cat-image-row';const preview=document.createElement('img');preview.src=url;preview.alt=index===0?(source?'Capa da transmissão':'Capa da partida'):'Imagem '+(index+1);preview.loading='lazy';preview.referrerPolicy='no-referrer';row.append(preview);
   const name=document.createElement('strong');name.textContent=index===0?'Capa principal':'Imagem '+(index+1);row.append(name);
   const actions=document.createElement('div');actions.className='cat-image-actions';
   const cover=button('Definir capa');cover.disabled=index===0;cover.onclick=()=>saveImages([url,...images.filter(x=>x!==url)]);
   const up=button('↑');up.setAttribute('aria-label','Mover imagem para cima');up.disabled=index===0;up.onclick=()=>{const order=[...images];[order[index-1],order[index]]=[order[index],order[index-1]];saveImages(order);};
   const down=button('↓');down.setAttribute('aria-label','Mover imagem para baixo');down.disabled=index===images.length-1;down.onclick=()=>{const order=[...images];[order[index+1],order[index]]=[order[index],order[index+1]];saveImages(order);};
   const del=button('Remover');del.onclick=()=>{if(confirm('Remover esta imagem do carrossel?'))saveImages(images.filter(x=>x!==url));};
   actions.append(cover,up,down,del);row.append(actions);list.append(row);
  });
  if(images.length>=6)return;
  const input=document.createElement('input');input.type='url';input.placeholder='https://exemplo.com/imagem.jpg';input.autocomplete='off';input.maxLength=1024;input.setAttribute('aria-label','URL direta da imagem');c.append(input);
  const preview=document.createElement('img');preview.className='cat-image-preview';preview.alt='Pré-visualização';preview.referrerPolicy='no-referrer';preview.hidden=true;c.append(preview);
  const add=button('Adicionar imagem','btn-primary');add.disabled=true;c.append(add);
  let timer,checked='';
  const verify=()=>{clearTimeout(timer);checked='';add.disabled=true;preview.hidden=true;preview.onload=preview.onerror=null;preview.removeAttribute('src');const url=input.value.trim();feedback.textContent='';if(!url)return;if(!directImg(url)){feedback.textContent='Cole um link direto HTTPS de imagem (JPG, PNG, WebP, GIF ou AVIF).';return;}if(images.includes(url)){feedback.textContent='Esta imagem já está no carrossel.';return;}feedback.textContent='Verificando imagem…';timer=setTimeout(()=>{if(!c.isConnected||input.value.trim()!==url)return;preview.onload=()=>{if(input.value.trim()!==url)return;checked=url;preview.hidden=false;feedback.textContent='Imagem pronta para adicionar.';add.disabled=false;};preview.onerror=()=>{if(input.value.trim()!==url)return;feedback.textContent='Não foi possível carregar a imagem. Verifique o link direto.';};preview.src=url;},350);};
  input.oninput=verify;add.onclick=()=>{if(checked&&checked===input.value.trim())saveImages([...images,checked]);};
 }

 const specs=[['station','Emissora / fonte'],['origin','Tipo de transmissão'],['commentary','Narração'],['quality','Qualidade'],['audio','Áudio'],['duration','Duração'],['file_size','Tamanho (bytes)','number'],['bitrate','Bitrate'],['notes','Observações'],['storage','Armazenamento (privado)'],['private_url','Link de download (privado)'],['active','Disponível no acervo','checkbox']];
 const decimal=n=>Number.isSafeInteger(n)?(n/100).toFixed(2).replace('.',','):'';
 function price(v){v=String(v).trim();if(!v)return null;if(!/^\d{1,7}([,.]\d{1,2})?$/.test(v))throw Error('Use um valor como 10,50.');const n=Math.round(Number(v.replace(',','.'))*100);if(n<1||n>100000000)throw Error('Informe um preço positivo até R$ 1.000.000,00.');return n;}
 function button(label,kind='btn-ghost'){const b=document.createElement('button');b.type='button';b.className='action-btn '+kind;b.textContent=label;return b;}
 function card(title,parent){const c=document.createElement('section');c.className='mp-settings-card cat-card';const h=document.createElement('h3');h.textContent=title;c.append(h);parent.append(c);return c;}
 function note(c,v){const p=document.createElement('p');p.className='cat-note';p.textContent=v;c.append(p);}
 async function save(path,x){await api('/'+game.id+path,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify(x)});}
 function inputFor(type,value){
  const i=document.createElement('input');i.type=type==='price'?'text':type||'text';if(type==='price'){i.inputMode='decimal';i.placeholder='Herdar valor';}
  if(type==='number'){i.min='0';i.step='1';}
  if(type==='url'){i.placeholder='https://exemplo.com/logo.png';i.maxLength=2048;i.autocomplete='off';}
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
  ok.onclick=async()=>{if(type==='url'&&i.value.trim()&&!i.checkValidity()){message('Informe uma URL HTTPS válida.');i.reportValidity();return;}if(identity&&String(valueNow())!==String(value??'')&&['Mandante','Visitante','Gols do mandante','Gols do visitante','Campeonato','Data'].includes(label)&&!confirm('Alterar este campo desvincula as estatísticas associadas. Continuar?'))return;
   ok.disabled=cancel.disabled=i.disabled=true;try{await commit(valueNow());await open(game.id);message('Campo salvo.');}catch(e){message(e.message);ok.disabled=cancel.disabled=i.disabled=false;}};
  i.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();ok.click();}if(e.key==='Escape')cancel.click();});
 }
 function form(s,meta,isNew=false){
  const c=isNew?card('Nova fonte',$('cat-sources')):group('', $('cat-sources'),'source:'+s.id,sourceSummary(s,meta)),motorFields=game?.sport==='motor'?[['event_name','Nome do evento','text','Classificatória, Corrida…'],['event_date','Data do evento','date',''],['event_country','País / bandeira','text','Brasil ou https://.../bandeira.svg']]:[];
  if(!isNew){
   field(c,'ID público',s.public_id,'number',v=>save('/sources',{id:s.id,field:'public_id',value:Number(v)}));
   note(c,'ID independente da planilha, da data e da API. Não altera pedidos existentes.');
   const se=meta.source_events?.[s.id]||{};for(const [k,label,type,ph] of motorFields){field(c,label,se[k.slice(6)]||'',type,v=>save('/sources',{id:s.id,field:k,value:v.trim()}));if(ph)c.lastElementChild.querySelector('input').placeholder=ph;}for(const [k,label,type] of specs)field(c,label,s[k],type,v=>save('/sources',{id:s.id,field:k,value:type==='number'?(v===''?null:Number(v)):v}));
   field(c,'Logo da emissora (URL)',meta.source_logo_overrides?.[s.id]||'','url',v=>save('/sources',{id:s.id,field:'station_logo_url',value:v.trim()}));
   note(c,'Vazio: usa a logo automática da emissora.');
   field(c,'Preço da fonte (R$)',decimal(meta.source_prices?.[s.id]),'price',v=>save('/sources',{id:s.id,field:'price_cents',value:price(v)}));
   note(c,'Vazio: herda o preço do jogo ou o valor padrão.');
   const srcImages=Array.isArray(meta.source_gallery_urls?.[s.id])?meta.source_gallery_urls[s.id]:[];
   galleryEditor(c,srcImages,game.id,s);
   return;
  }
  editing=c;
  note(c,'O ID público será gerado automaticamente e poderá ser editado após salvar.');
  const f=document.createElement('form');c.append(f);for(const [k,label,type,ph] of motorFields){const l=document.createElement('label');l.className='cat-field';l.textContent=label;const i=inputFor(type,'');i.name=k;if(ph)i.placeholder=ph;l.append(i);f.append(l);}
  for(const [k,label,type] of [...specs,['station_logo_url','Logo da emissora (URL)','url'],['price_cents','Preço da fonte (R$)','price']]){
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

 function createView(mode='manual',selected=null,sport='football'){
  game=null;editing=null;openSections.clear();$('cat-list').hidden=true;$('cat-editor').hidden=true;const root=$('cat-create');root.hidden=false;root.replaceChildren();message(sport==='motor'?'Novo grupo':sport==='football'?'Nova partida':'Novo evento');
  const back=button('‹ Voltar ao acervo');back.onclick=()=>load(page);root.append(back);
  const categories=document.createElement('div');categories.className='cat-create-actions';for(const [key,label] of Object.entries(sportLabels)){const b=button(label,sport===key?'btn-primary':'btn-ghost');b.onclick=()=>createView('manual',null,key);categories.append(b);}root.append(categories);
  const modes=document.createElement('div');modes.className='cat-create-actions';
  for(const [key,label] of (sport==='football'?[['manual','Cadastro manual'],['api','Buscar na API']]:[['manual','Cadastro manual']])){const b=button(label,mode===key?'btn-primary':'btn-ghost');b.onclick=()=>createView(key,null,sport);modes.append(b);}root.append(modes);
  function addField(f,k,label,type,value,required=false,readonly=false){
   const l=document.createElement('label');l.className='cat-field';l.textContent=label;const i=inputFor(type,value);i.name=k;i.required=required;i.readOnly=readonly;if(type==='number')i.max='999';l.append(i);f.append(l);return i;
  }
  if(mode==='api'&&!selected){
   const c=card('Localizar partida',root),f=document.createElement('form');c.append(f);
   addField(f,'team','Nome do time','text','',true);addField(f,'date','Data (opcional)','date','');addField(f,'competition','Campeonato (opcional)','text','');
   note(f,'A busca usa a API de informações existente. Fontes e links externos não serão importados.');
   const b=button('Buscar partidas','btn-primary');b.type='submit';f.append(b);const results=document.createElement('div');results.className='cat-create-results';c.append(results);
   async function search(p=1){
    b.disabled=true;results.replaceChildren();message('Consultando API…');
    try{const q=new URLSearchParams(new FormData(f));q.set('page',p);const d=await api('/search-external?'+q);if(!root.isConnected||root.hidden||!c.isConnected)return;
     message('Busca concluída.');if(!d.data.length)note(results,'Nenhuma partida nesta página. Tente outro nome ou avance a página.');
     for(const x of d.data){const b=button('');b.className='cat-match';b.innerHTML=matchMarkup({...x,metadata:JSON.stringify(x)},[]);b.onclick=()=>createView('api',x);results.append(b);}logos(results);
     const nav=document.createElement('div');nav.className='cat-create-actions';const prev=button('‹ Anterior'),next=button('Próxima ›');prev.disabled=p<=1;next.disabled=p>=d.pagination.total_pages;prev.onclick=()=>search(p-1);next.onclick=()=>search(p+1);nav.append(prev,next);results.append(nav);
    }catch(e){message(e.message);note(results,e.message);}finally{b.disabled=false;}
   }
   f.onsubmit=e=>{e.preventDefault();search();};return;
  }
  const c=card(selected?'Confirmar partida da API':sport==='motor'?'Dados do grupo':sport==='football'?'Dados da partida':'Dados do evento',root),f=document.createElement('form');c.append(f);
  if(selected)note(c,'Confira as informações. Os dados esportivos serão consultados novamente ao salvar.');
  const fields=sport==='football'?[['home','Mandante','text',true],['away','Visitante','text',true],['competition','Campeonato','text',true],['phase','Fase / rodada','text',false],['date','Data','date',true],['time','Horário (Brasília)','time',false],['home_goals','Gols do mandante','number',false],['away_goals','Gols do visitante','number',false]]
    :sport==='motor'?[['competition','Série / campeonato','text',true],['phase','Nome do grupo','text',true],['date','Início','date',true],['end_date','Fim','date',false]]
    :[['home','Nome do evento','text',true],['competition','Campeonato / modalidade','text',true],['phase','Etapa / fase','text',false],['date','Data','date',true],['time','Horário (Brasília)','time',false]];
  for(const [k,l,t,req] of fields)addField(f,k,l,t,selected?.[k]??'',req,!!selected);
  addField(f,'city','Cidade','text',selected?.city||'');addField(f,'region','Estado / região','text',selected?.region||'');
  for(const [key,label] of logoFields.filter(x=>sport==='football'||x[2]==='competition'))addField(f,key,label,'url','');
  addField(f,'price_cents','Preço individual (R$)','price','');
  let eventRows=null;
  if(sport==='motor'){
   const evCard=card('Eventos do grupo',root),rows=document.createElement('div');evCard.append(rows);eventRows=rows;
   note(evCard,'O grupo é a etapa. Exemplo: GP do Brasil, com Classificatória e Corrida dentro. Cada um leva a própria informação.');
   const addEv=()=>{const n=rows.querySelectorAll('[data-ev-block]').length+1;const body=group('Evento '+n,rows,'create-event:'+Date.now()+n,'<strong>Evento '+n+'</strong><span class="cat-expand" aria-hidden="true">⌄</span>',true);body.dataset.evBlock='1';for(const [k,l,t] of eventInfoFields){const lab=document.createElement('label');lab.className='cat-field';lab.textContent=l;const i=inputFor(t||'text','');i.dataset.ev=k;if(k==='name')i.placeholder='Classificatória, Corrida…';lab.append(i);body.append(lab);}const rm=button('Remover evento');rm.type='button';rm.onclick=()=>body.parentElement.remove();body.append(rm);};
   addEv();addEv();const more=button('+ Adicionar evento','btn-ghost');more.type='button';more.onclick=addEv;evCard.append(more);
  }
  note(f,sport==='motor'?'O grupo aparece no acervo de automobilismo. As fontes de vídeo são cadastradas depois.':'O jogo ficará no painel e aparecerá no catálogo público depois que você cadastrar uma fonte própria.');
  const b=button(sport==='motor'?'Salvar grupo':sport==='football'?'Salvar partida':'Salvar evento','btn-primary');b.type='submit';f.append(b);
  const feedback=document.createElement('div');feedback.setAttribute('role','status');f.append(feedback);
  f.onsubmit=async e=>{e.preventDefault();b.disabled=true;feedback.replaceChildren();try{
    const x=Object.fromEntries(new FormData(f));x.sport=sport;x.price_cents=price(x.price_cents);if(sport==='football')for(const k of ['home_goals','away_goals'])x[k]=x[k]===''?null:Number(x[k]);if(selected)x.external_id=selected.external_id;
    if(sport==='motor'){x.home=x.phase;}
    if(eventRows)x.events=[...eventRows.querySelectorAll('[data-ev-block]')].map(row=>{const o={};row.querySelectorAll('[data-ev]').forEach(i=>{o[i.dataset.ev]=i.type==='checkbox'?i.checked:i.value.trim();});return o;}).filter(e=>e.name||e.date||e.station||e.notes);
    const d=await api('',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(x)});await open(d.id);message(sport==='motor'?'Grupo cadastrado.':'Evento cadastrado. Adicione sua fonte de vídeo.');
   }catch(e){note(feedback,e.message);if(e.existing_id){const existing=button('Abrir partida existente','btn-primary');existing.onclick=()=>open(e.existing_id);feedback.append(existing);}}finally{b.disabled=false;}
  };
 }
 document.addEventListener('DOMContentLoaded',()=>{
  $('cat-add-game').onclick=()=>createView('manual',null,$('cat-sport-filter').value==='all'?'football':$('cat-sport-filter').value);
  $('cat-sport-filter').onchange=()=>load(1);
  $('cat-filter').onsubmit=e=>{e.preventDefault();load(1);};
  $('cat-prev').onclick=()=>load(page-1);$('cat-next').onclick=()=>load(page+1);$('cat-back').onclick=()=>{if(!editing||confirm('Descartar a edição atual?'))load(page);};
 });
 return {load,open};
})();

