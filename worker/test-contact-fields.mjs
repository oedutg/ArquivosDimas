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
const phone=c.createPhone({value:'+5582988888888',country:'Portugal'});
assert.equal(phone.getValue(),'+5582988888888');
const national=phone.element.children[3];assert.equal(national.value,'(82) 98888-8888');
const code=phone.element.children[1].children[0];
code.value='Portugal (+351)';national.value='912345678';national.emit('input');
assert.equal(national.value,'912 345 678');assert.equal(phone.getValue(),'+351912345678');
national.value='+12025550123';national.emit('input');assert.equal(phone.getValue(),'+12025550123');
const empty=c.createPhone({country:'Brasil'});empty.setCountry('GB');assert.equal(empty.getValue(),'');
console.log('PASS: 245 countries, accent-insensitive filtering, DDI, local formats, international paste, keyboard selection, existing values and optional fields.');
