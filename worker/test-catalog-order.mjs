import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { catalogPublic, catalogAdmin } from './catalog.mjs';

const db = new DatabaseSync(':memory:');
for (const name of ['0007_catalog','0009_catalog_public_ids','0011_catalog_sports']) {
  db.exec(readFileSync(new URL('./migrations/'+name+'.sql', import.meta.url), 'utf8'));
}
const DB = { prepare(query) {
  let args = [];
  return {
    bind(...values) { args = values; return this; },
    async first() { return db.prepare(query).get(...args) || null; },
    async all() { return { results: db.prepare(query).all(...args) }; }
  };
}};
const env = { DB };
const day = new Intl.DateTimeFormat('en-CA', {timeZone:'America/Sao_Paulo'}).format(new Date());
const prev = new Date(Date.parse(day)-86400000).toISOString().slice(0,10);
const next = new Date(Date.parse(day)+86400000).toISOString().slice(0,10);
function add(id, date, metadata, sport='football', home='Time A') {
  db.prepare('INSERT INTO owner_catalog_games(id,date,home,away,competition,metadata,sport) VALUES(?,?,?,?,?,?,?)')
    .run(id,date,home,'Time B','Copa Teste',JSON.stringify(metadata),sport);
  db.prepare('INSERT INTO owner_catalog_sources(id,game_id,station,commentary,active) VALUES(?,?,?,?,1)')
    .run('source-'+id,id,'TV Teste','Narrador Teste');
}
add('a-early',day,{kickoff_excel:day+'T01:00:00-03:00'});
add('z-late',day,{kickoff_excel:day+'T23:00:00-03:00'});
add('c-middle',day,{kickoff_api:next+'T00:00:00Z'}); // 21h Brasília
add('b-local',day,{kickoff_excel:day+' 20:00:00'});
add('e-tie',day,{kickoff_api:day+'T20:00:00-03:00'});
add('d-priority',day,{kickoff_excel:day+'T17:00:00-03:00',kickoff_api:day+'T23:59:00-03:00'});
add('f-fallback',day,{kickoff_excel:'',kickoff_api:day+'T16:00:00-03:00'});
add('m-midnight',day,{kickoff_excel:day+'T00:00:00-03:00'});
add('n-no-time',day,{kickoff_excel:day});
add('o-invalid',day,{kickoff_excel:'unavailable'});
add('p-unknown',day,{});
add('k-yesterday',prev,{kickoff_excel:prev+'T23:59:00-03:00'});
add('j-tomorrow',next,{kickoff_excel:next+'T00:00:00-03:00'});
add('m-motor',day,{kickoff_excel:day+'T18:00:00-03:00'},'motor');
add('m-motor-early',day,{kickoff_excel:day+'T09:00:00-03:00'},'motor');
add('m-multi',day,{kickoff_excel:day+'T19:00:00-03:00'},'multisport');
add('m-multi-early',day,{kickoff_api:day+'T05:00:00Z'},'multisport');
const expected = ['j-tomorrow','z-late','c-middle','b-local','e-tie','d-priority','f-fallback','a-early','m-midnight','n-no-time','o-invalid','p-unknown','k-yesterday'];
const base = '/api/owner/catalog';
const football = base+'/v2/matches/football/';
const all = base+'/v2/matches/all/';
const mixed = [...expected];
mixed.splice(mixed.indexOf('d-priority'),0,'m-multi','m-motor');
mixed.splice(mixed.indexOf('a-early'),0,'m-motor-early','m-multi-early');
async function list(path, params={}, admin=false) {
  const request = new Request('https://example.test'+path+'?'+new URLSearchParams(params));
  const response = await (admin ? catalogAdmin : catalogPublic)(request,env,path,'GET');
  assert.equal(response.status,200);
  const result = await response.json();
  assert.equal(result.success,true);
  return result;
}
const ids = result => result.data.map(item=>item.id);
assert.deepEqual(ids(await list(football)),expected);
for (const filter of [
  {q:'Copa Teste'}, {search:'Time A'}, {team:'Time A'}, {competition:'Copa Teste'},
  {championship:'Copa Teste'}, {commentary:'Narrador Teste'},
  {q:'TV Teste',team:'Time A',competition:'Copa Teste',commentary:'Narrador Teste'}
]) {
  assert.deepEqual(ids(await list(football,filter)),expected,JSON.stringify(filter));
  const pages = [];
  for (let page=1; page<=Math.ceil(expected.length/3); page++) {
    const result = await list(football,{...filter,page,max_items:3});
    assert.equal(result.pagination.total_items,expected.length);
    assert.equal(result.pagination.total_pages,Math.ceil(expected.length/3));
    pages.push(...ids(result));
  }
  assert.deepEqual(pages,expected,'pagination '+JSON.stringify(filter));
}
assert.deepEqual(ids(await list(all,{commentary:'Narrador Teste'})),mixed);
assert.deepEqual(ids(await list(base+'/v2/motorsport/')),['m-motor','m-motor-early']);
assert.deepEqual(ids(await list(base+'/v2/matches/multisport/')),['m-multi','m-multi-early']);
assert.deepEqual(ids(await list(base+'/archive/matches',{today_in_history:'true'})),expected.slice(1,-1));
assert.deepEqual(ids(await list('/api/owner/admin/catalog',{sport:'football'},true)),expected);
assert.deepEqual(ids(await list('/api/owner/admin/catalog',{},true)),mixed);
assert.deepEqual(ids(await list(football,{q:'no matching term'})),[]);
console.log('PASS: chronological catalog ordering, filters, pagination, time zones, missing/midnight/tied times, history and mixed sports.');
