import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const read = file => readFileSync(new URL('../'+file, import.meta.url), 'utf8');
const ui = read('js/ui-components.js');
const detail = read('request-detail.html');
const list = read('my-requests.html');
const translation = read('js/translation.js');
const context = vm.createContext({
  t: key => key, loc: () => 'pt-BR', esc: value => String(value ?? ''),
  paymentFigures: () => null, buildPaymentSection: () => '', paymentSummaryHtml: () => ''
});
vm.runInContext(ui, context);
vm.runInContext('const kv = keyValueRow;'+detail.slice(detail.indexOf('function buildOrderDetail(o)'), detail.indexOf('// Valores do pedido normalizados')), context);
vm.runInContext(list.slice(list.indexOf('function buildOrderCard(o)'), list.indexOf('function statusPtBR(s)')), context);
const { orderProgress, stepsHtml, buildOrderDetail, buildOrderCard } = context;
const link = { proxyUrl:'/api/owner/download/owner/id/0', disabled:false, expiresAt:null };
const noLink = { id:'1', label:'Jogo', link:null };
const available = { id:'1', label:'Jogo', link };
const base = { id:'ORD-test', createdAt:'2026-12-30T08:00:00Z', contact:{channel:'email',value:'test@example.test'}, status:'pending', items:[noLink], access:{paid:false,showLinks:false,showPayment:true} };
const paid = {...base, access:{paid:true,showLinks:false}};
const ready = {...paid,status:'ready',access:{paid:true,showLinks:true}};
const cases = [
  [base,0,'requestPaymentWaiting'],
  [{...base,status:'ready',items:[available]},0,'requestPaymentWaiting'],
  [{...base,status:'processing',payment:{status:'cancelled'}},0,'requestPaymentCancelled'],
  [{...base,payment:{status:'test_approved'}},0,'requestProgressTestPayment'],
  [paid,1,'requestProgressPreparing'],
  [{...paid,status:'processing',items:[available]},1,'requestProgressPreparing'],
  [ready,1,'requestProgressPreparing'],
  [{...ready,items:[available,noLink]},1,'requestProgressPartial'],
  [{...ready,items:[{...available,link:{...link,disabled:true}}]},1,'requestProgressPreparing'],
  [{...ready,items:[{...available,link:{...link,expiresAt:'2000-01-01T00:00:00Z'}}]},1,'requestProgressPreparing'],
  [{...ready,items:[{...available,link:{url:'https://private.invalid/file'}}]},1,'requestProgressPreparing'],
  [{...ready,items:[available]},3,'requestProgressAvailable'],
  [{...ready,status:'completed',items:[available]},3,'requestProgressAvailable'],
  [{...ready,status:'expired',items:[available]},-1,'requestStatusExpired'],
  [{...ready,status:'cancelled',items:[available]},-1,'requestStatusCancelled'],
];
for (const [o,step,label] of cases) {
  assert.equal(orderProgress(o).step,step,JSON.stringify(o));
  assert.equal(orderProgress(o).label,label);
  const markup = stepsHtml(o);
  if (step < 0) assert.equal(markup,'');
  else {
    for (const key of ['requestProgressPayment','requestProgressPreparation','requestProgressAvailable']) assert.ok(markup.includes(key));
    assert.equal((markup.match(/stepper-step done/g)||[]).length,step);
    assert.equal((markup.match(/aria-current="step"/g)||[]).length,step===3?0:1);
  }
  const card=buildOrderCard(o);
  assert.ok(card.includes(label));
  const body=buildOrderDetail(o).body;
  assert.ok(!body.includes('requestStatusPending'));
  assert.ok(!body.includes('requestStatusProcessing'));
  if(step<0) assert.ok(body.includes(label));
  else assert.ok(body.includes(label));
}
for(const key of ['requestProgressPayment','requestProgressPreparation','requestProgressSituation','requestProgressAvailable','requestProgressPreparing','requestProgressPartial','requestProgressTestPayment']) {
  assert.equal((translation.match(new RegExp('\\b'+key+'\\s*:', 'g'))||[]).length,2,key);
}
for (const html of [detail,list]) {
  for (const [,script] of html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)) if(script.trim()) new vm.Script(script);
  assert.ok(html.includes('js/ui-components.js?v=progress1'));
  assert.ok(html.includes('js/translation.js?v=progress1'));
}
console.log('PASS: order progress and both customer views, 15 states, accessible stepper, translations and script syntax.');
