import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const require=createRequire(import.meta.url);
const libphonenumber=require('../js/vendor/libphonenumber/libphonenumber-min.js');
class El {
 constructor(tag){this.tag=tag;this.children=[];this.attrs={};this.handlers={};this.value='';this.hidden=false;this.classList={toggle(){}};this.selectionStart=0;}
 append(...nodes){this.children.push(...nodes);}
 replaceChildren(...nodes){this.children=nodes;}
 setAttribute(k,v){this.attrs[k]=v;}
 removeAttribute(k){delete this.attrs[k];}
 addEventListener(k,fn){(this.handlers[k]||=[]).push(fn);}
 emit(key,extra={}){for(const fn of this.handlers[key]||[])fn({preventDefault(){},stopPropagation(){},...extra});}
 focus(){}
 select(){}
 contains(el){return this.children.includes(el);}
 scrollIntoView(){}
 setSelectionRange(){}
}
const sandbox={libphonenumber,document:{createElement:tag=>new El(tag)},Intl,Error, setTimeout};
vm.runInNewContext(readFileSync(new URL('../js/contact-fields.js',import.meta.url),'utf8'),sandbox);
const c=sandbox.ContactFields;
assert.ok(c.countries.length>=240);
assert.equal(c.find('Brasil').iso,'BR');
assert.equal(c.find('Brazil').iso,'BR');
assert.equal(c.countryFor('Portugal'),'PT');
assert.ok(c.search('estados unidos').some(x=>x.iso==='US'));
assert.ok(c.search('mexico').some(x=>x.iso==='MX'));
assert.equal(c.search('+55',true)[0].iso,'BR');
assert.equal(c.search('canada')[0].iso,'CA');
assert.equal(c.formatNational('82988888888','BR'),'(82) 98888-8888');
assert.equal(c.phoneValue('(82) 98888-8888','BR'),'+5582988888888');
assert.equal(c.formatNational('2025550123','US'),'(202) 555-0123');
assert.equal(c.phoneValue('2025550123','US'),'+12025550123');
assert.equal(c.formatNational('912345678','PT'),'912 345 678');
assert.equal(c.phoneValue('912345678','PT'),'+351912345678');
assert.equal(c.phoneValue('02079460958','GB'),'+442079460958');
assert.equal(c.phoneValue('','BR'),'');
assert.throws(()=>c.phoneValue('123','BR'));
assert.throws(()=>c.phoneValue('+351912345678','BR'));
assert.equal(c.existingPhone('+5582988888888','US').iso,'BR');
assert.equal(c.displayPhone('+5582988888888'),'+55 (82) 98888-8888');
assert.equal(c.displayPhone('legacy value'),'legacy value');
// UI search, keyboard selection, preserved optional country and legacy values.
const pick=c.createCountry({value:'Brasil'});assert.equal(pick.getValue(),'Brasil');
pick.input.emit('focus');pick.input.value='portu';pick.input.emit('input');
const list=pick.element.children[1];assert.equal(list.hidden,false);assert.equal(list.children.length,1);
pick.input.emit('keydown',{key:'ArrowDown'});pick.input.emit('keydown',{key:'Enter'});
assert.equal(pick.getIso(),'PT');assert.equal(pick.getValue(),'Portugal');
pick.input.value='inexistente';assert.throws(()=>pick.getValue());
pick.input.value='';assert.equal(pick.getValue(),'');
assert.equal(c.createCountry({value:'País antigo'}).getValue(),'País antigo');
// A mobile tap must select even when focus leaves the input before the synthetic click.
const touch=c.createCountry({value:'Brasil'});touch.input.emit('focus');touch.input.value='portu';touch.input.emit('input');
const touchList=touch.element.children[1],portugal=touchList.children[0],gesture={pointerId:17,pointerType:'touch',button:0,clientX:20,clientY:80};
portugal.emit('pointerdown',gesture);touch.element.emit('focusout',{relatedTarget:null});assert.equal(touchList.hidden,false);
portugal.emit('pointerup',gesture);assert.equal(touch.getIso(),'PT');assert.equal(touchList.hidden,true);
touch.input.emit('focus');touch.input.value='brasil';touch.input.emit('input');
const brazil=touchList.children[0];brazil.emit('pointerdown',gesture);brazil.emit('pointermove',{...gesture,clientY:120});brazil.emit('pointerup',{...gesture,clientY:120});
assert.equal(touchList.hidden,false,'scroll gesture must not select');
brazil.emit('pointerdown',gesture);brazil.emit('pointercancel',gesture);brazil.emit('pointerup',gesture);assert.equal(touchList.hidden,false,'cancelled gesture must not select');
brazil.emit('pointerdown',gesture);brazil.emit('pointerup',gesture);assert.equal(touch.getIso(),'BR');
const phone=c.createPhone({value:'+5582988888888',country:'Portugal'});
assert.equal(phone.getValue(),'+5582988888888');
const national=phone.element.children[3];assert.equal(national.value,'(82) 98888-8888');
const dialPicker=phone.element.children[1],code=dialPicker.children[0];
code.emit('focus');code.value='portu';code.emit('input');const dialOption=dialPicker.children[1].children[0];dialOption.emit('pointerdown',gesture);dialPicker.emit('focusout',{relatedTarget:null});dialOption.emit('pointerup',gesture);
assert.equal(code.value,'Portugal (+351)');
national.value='912345678';national.emit('input');
assert.equal(national.value,'912 345 678');assert.equal(phone.getValue(),'+351912345678');
national.value='+12025550123';national.emit('input');assert.equal(phone.getValue(),'+12025550123');
const empty=c.createPhone({country:'Brasil'});empty.setCountry('GB');assert.equal(empty.getValue(),'');
console.log('PASS: 245 countries, accent-insensitive filtering, DDI, local formats, international paste, touch selection, scroll/cancel, keyboard selection, existing values and optional fields.');
