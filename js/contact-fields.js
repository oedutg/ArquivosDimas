/* Country picker + international phone input. The phone metadata is vendored locally. */
(function(root){
 'use strict';
 const lib=root.libphonenumber;
 if(!lib)throw Error('Formato internacional de telefone indisponível.');
 const names=new Intl.DisplayNames(['pt-BR'],{type:'region',fallback:'code'});
 const english=new Intl.DisplayNames(['en'],{type:'region',fallback:'code'});
 const normalize=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
 const countries=lib.getCountries().map(iso=>({iso,name:names.of(iso),en:english.of(iso),dial:'+'+lib.getCountryCallingCode(iso)})).sort((a,b)=>a.name.localeCompare(b.name,'pt-BR'));
 const find=v=>countries.find(c=>[c.iso,c.name,c.en].some(x=>normalize(x)===normalize(v)));
 const countryFor=v=>find(v)?.iso||'BR';
 const search=(query,dial=false)=>{
  const q=normalize(query);
  return countries.filter(c=>[c.name,c.en,c.iso,...(dial?[c.dial,c.dial.slice(1)]:[])].some(x=>normalize(x).includes(q)));
 };
 const digits=v=>String(v||'').replace(/\D/g,'');
 const formatNational=(value,iso)=>new lib.AsYouType(iso).input(digits(value));
 function existingPhone(value,iso){
  const raw=String(value||'').trim();
  if(raw.startsWith('+')){
   const parsed=lib.parsePhoneNumberFromString(raw);
   if(parsed){
    const country=parsed.country||(lib.getCountryCallingCode(iso)===parsed.countryCallingCode?iso:countries.find(c=>c.dial==='+'+parsed.countryCallingCode)?.iso);
    if(country)return {iso:country,national:parsed.nationalNumber};
   }
   // A malformed legacy value is not silently reinterpreted as a local phone.
   return {iso,national:raw,invalid:true};
  }
  return {iso,national:digits(raw)};
 }
 function phoneValue(value,iso){
  const raw=String(value||'').trim();if(!raw)return '';
  const number=lib.parsePhoneNumberFromString(raw.startsWith('+')?raw:digits(raw),iso);
  if(!number||!number.isPossible()||number.number.length>16||number.countryCallingCode!==lib.getCountryCallingCode(iso))throw Error('Confira o número e o código do país selecionado.');
  return number.number;
 }
 function displayPhone(value){try{if(String(value||'').startsWith('+')){const parsed=lib.parsePhoneNumberFromString(value);if(parsed?.country==='BR')return '+55 '+parsed.formatNational();return parsed?.formatInternational()||value;}}catch{}return value||'';}
 let serial=0;
 const node=(tag,className,text)=>{const e=document.createElement(tag);if(className)e.className=className;if(text!==undefined)e.textContent=text;return e;};
 function createCountry({value='',dial=false,onChange=()=>{},label=dial?'País e código de discagem':'País'}={}){
  const wrapper=node('div','contact-picker'),input=node('input','contact-input'),list=node('div','contact-list');
  const groupId='contact-list-'+(++serial);list.id=groupId;list.setAttribute('role','listbox');list.hidden=true;
  input.id='contact-input-'+serial;input.type='search';input.autocomplete='off';input.placeholder=dial?'Pesquisar país ou DDI':'Pesquisar país';input.setAttribute('aria-label',label);input.setAttribute('role','combobox');input.setAttribute('aria-autocomplete','list');input.setAttribute('aria-controls',groupId);input.setAttribute('aria-expanded','false');
  wrapper.append(input,list);
  let current=find(value),legacy=current?'':String(value||''),filtered=[],active=-1,tap=null;
  const text=c=>dial?c.name+' ('+c.dial+')':c.name;
  function select(c,notify=true){current=c;legacy='';input.value=c?text(c):'';hide();if(notify)onChange(c);}
  function hide(){tap=null;list.hidden=true;input.setAttribute('aria-expanded','false');input.removeAttribute('aria-activedescendant');active=-1;}
  function activate(i){
   if(!filtered.length)return;active=Math.max(0,Math.min(filtered.length-1,i));
   for(const [index,opt] of Array.from(list.children).entries())opt.classList.toggle('active',index===active);
   const opt=list.children[active];input.setAttribute('aria-activedescendant',opt.id);opt.scrollIntoView({block:'nearest'});
  }
  function show(query=''){
   filtered=search(query,dial);list.replaceChildren();active=-1;
   if(!filtered.length)list.append(node('div','contact-no-results','Nenhum país encontrado.'));
   for(const [i,c] of filtered.entries()){
    const row=node('button','contact-option');row.type='button';row.tabIndex=-1;row.id=groupId+'-'+i;row.setAttribute('role','option');row.setAttribute('aria-selected',String(current?.iso===c.iso));
    row.append(node('span','contact-option-name',c.name));if(dial)row.append(node('span','contact-option-dial',c.dial));
    // Keep the search input focused during the gesture. A synthesized mobile click
    // can be lost when the keyboard closes and the dialog moves. Select on a
    // completed tap instead, never on a scroll or cancelled pointer.
    row.addEventListener('pointerdown',e=>{
     if(e.button!==undefined&&e.button!==0)return;
     e.preventDefault();
     tap={id:e.pointerId,row,x:e.clientX,y:e.clientY,moved:false};
    });
    row.addEventListener('pointermove',e=>{
     if(tap?.id===e.pointerId&&Math.hypot(e.clientX-tap.x,e.clientY-tap.y)>12)tap.moved=true;
    });
    row.addEventListener('pointerup',e=>{
     if(tap?.id!==e.pointerId)return;
     if(tap.row!==row){tap=null;return;}
     const moved=tap.moved||Math.hypot(e.clientX-tap.x,e.clientY-tap.y)>12;
     tap=null;
     if(moved||list.hidden)return;
     e.preventDefault();select(c);
    });
    row.addEventListener('pointercancel',()=>{tap=null;});
    row.addEventListener('click',e=>{
     // Keyboard/assistive-technology activation and legacy mouse fallback.
     if(list.hidden)return;
     if(e.detail===0||!('PointerEvent' in root)){select(c);}
    });
    list.append(row);
   }
   list.hidden=false;input.setAttribute('aria-expanded','true');input.removeAttribute('aria-activedescendant');
  }
  input.value=current?text(current):legacy;
  input.addEventListener('focus',()=>{input.select();show(input.value===(current?text(current):legacy)?'':input.value);});
  input.addEventListener('click',()=>{if(list.hidden)show(input.value===(current?text(current):legacy)?'':input.value);});
  input.addEventListener('input',()=>show(input.value));
  input.addEventListener('keydown',e=>{
   if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();if(list.hidden)show('');activate(active<0?(e.key==='ArrowDown'?0:filtered.length-1):active+(e.key==='ArrowDown'?1:-1));}
   if(e.key==='Enter'&&!list.hidden){e.preventDefault();if(active>=0)select(filtered[active]);else if(filtered.length===1)select(filtered[0]);}
   if(e.key==='Escape'&&!list.hidden){e.preventDefault();e.stopPropagation();input.value=current?text(current):legacy;hide();}
  });
  wrapper.addEventListener('focusout',e=>{
   if(!wrapper.contains(e.relatedTarget)&&!tap)hide();
  });
  function resolved(){
   const raw=input.value.trim();if(!raw){if(dial)throw Error('Selecione o país do telefone.');return null;}
   if(current&&raw===text(current))return current;
   const exact=find(raw)||countries.find(c=>normalize(text(c))===normalize(raw));
   if(exact){select(exact,false);return exact;}
   if(!dial&&legacy&&raw===legacy)return {name:legacy,iso:''};
   throw Error('Selecione um país da lista.');
  }
  return {element:wrapper,input,focus:()=>input.focus(),getValue:()=>resolved()?.name||'',getIso:()=>resolved()?.iso||'',setIso:(iso,notify=false)=>{const c=find(iso);if(c)select(c,notify);},hide};
 }
 function createPhone({value='',country='BR'}={}){
  const old=existingPhone(value,countryFor(country)),wrapper=node('div','contact-phone'),label=node('label','contact-label','País e código de discagem');
  const picker=createCountry({value:old.iso,dial:true,onChange:()=>format()});
  const number=node('input','contact-input'),numberLabel=node('label','contact-label','Número de telefone');
  number.type='tel';number.autocomplete='tel-national';number.inputMode='tel';number.maxLength=40;number.id='contact-number-'+(++serial);numberLabel.htmlFor=number.id;
  label.htmlFor=picker.input.id='contact-country-'+(++serial);
  const hint=node('p','contact-hint','O código internacional é adicionado automaticamente.');
  wrapper.append(label,picker.element,numberLabel,number,hint);
  number.value=old.invalid?old.national:formatNational(old.national,old.iso);
  function placeholder(){
   let iso;try{iso=picker.getIso();}catch{return;}
   // The formatting metadata controls the number, not a fixed Brazilian mask.
   number.placeholder=iso==='BR'?'(00) 00000-0000':'Número com código de área';
  }
  function format(){
   let iso;try{iso=picker.getIso();}catch{return;}
   const raw=number.value;
   if(raw.trim().startsWith('+')){
    const parsed=lib.parsePhoneNumberFromString(raw);
    if(parsed?.country){picker.setIso(parsed.country);number.value=formatNational(parsed.nationalNumber,parsed.country);placeholder();}
    return;
   }
   const caret=number.selectionStart,prior=digits(raw.slice(0,caret)).length;
   const result=formatNational(raw,iso);number.value=result;placeholder();
   if(caret!==null&&caret<raw.length){
    let at=0,count=0;while(at<result.length&&count<prior){if(/\d/.test(result[at]))count++;at++;}number.setSelectionRange(at,at);
   }
  }
  number.addEventListener('input',format);placeholder();
  return {element:wrapper,focus:()=>number.focus(),setCountry:iso=>{if(!number.value.trim()){picker.setIso(iso);placeholder();}},getValue:()=>{
   if(!number.value.trim())return '';
   return phoneValue(number.value,picker.getIso());
  }};
 }
 root.ContactFields=Object.freeze({countries,search,find,countryFor,formatNational,existingPhone,phoneValue,displayPhone,createCountry,createPhone});
})(globalThis);
