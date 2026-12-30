import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const origin = 'https://arthurdimas.com.br';
const pages = {
  "index.html": "/",
  "about.html": "/about",
  "changelog.html": "/changelog",
  "collection.html": "/collection",
  "teams.html": "/teams",
  "competitions.html": "/competitions",
  "commentators.html": "/commentators"
};
const sitemap = read('sitemap.xml');
const urls = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m=>m[1]);
assert.deepEqual(urls, Object.values(pages).map(path=>origin+path));
assert.match(read('robots.txt'), /User-agent: \*\s+Allow: \//);
assert.ok(read('robots.txt').includes('Sitemap: '+origin+'/sitemap.xml'));
for (const [file,path] of Object.entries(pages)) {
  const html = read(file).split('</head>')[0];
  assert.equal((html.match(/name="robots"/g)||[]).length,1,file);
  assert.ok(html.includes('content="index, follow"'),file);
  assert.equal((html.match(/rel="canonical"/g)||[]).length,1,file);
  for (const key of ['rel="canonical" href','property="og:url" content','name="twitter:url" content']) assert.ok(html.includes(key+'="'+origin+path+'"'),file+' '+key);
  assert.match(html, /name="description" content="[^"]+"/,file);
  assert.ok(!html.includes('workers.dev'),file);
}
for (const file of ['account.html','admin.html','my-requests.html','request-detail.html','storage.html','detail.html','match.html','watch.html','event.html']) {
  assert.match(read(file).split('</head>')[0], /name="robots" content="noindex(?:, nofollow)?"/,file);
  assert.ok(!urls.includes(origin+'/'+file.replace('.html','')),file);
}
console.log('SEO: 7 URLs públicas e 9 páginas não indexáveis verificadas.');
