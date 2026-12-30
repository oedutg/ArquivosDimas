/* Service worker — cache do "shell" do Sports Archive.
   Estratégia:
   - Navegação (HTML): rede primeiro, cache como fallback offline.
   - CSS/JS/componentes/ícones do mesmo domínio: stale-while-revalidate.
   - Requisições de outros domínios (APIs, imagens externas, Google): nunca interceptadas.
   Incremente CACHE_VERSION ao publicar mudanças no shell. */
const CACHE_VERSION = 'sa-shell-v41';
const SHELL = [
  '/', '/index.html', '/collection.html',
  '/css/theme.css', '/css/components.css', '/css/ui-components.css', '/css/modal.css', '/js/ui-components.js', '/css/collection.css',
  '/css/banner.css', '/js/banner.js', '/css/home.css',
  '/js/config.js', '/js/translation.js', '/js/utils.js',
  '/components/header.html', '/components/footer.html'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_VERSION)
      .then(cache => Promise.allSettled(SHELL.map(url => cache.add(url))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE_VERSION).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  // Não armazenar dados de sessão, pedidos, desafios OAuth ou respostas administrativas.
  if (url.pathname === '/api' || url.pathname.startsWith('/api/')) return;
  if (/^\/(admin|my-requests|request-detail|account|microsoft-return)(?:\.html)?(?:\/|$)/.test(url.pathname)) return;
  if (req.headers.has('Authorization') || req.cache === 'no-store') return;

  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then(res => {
          if (res.ok && !/no-store|private/i.test(res.headers.get('Cache-Control') || '')) {
            const copy = res.clone();
            caches.open(CACHE_VERSION).then(c => c.put(req, copy));
          }
          return res;
        })
        .catch(() => caches.match(req).then(hit => hit || caches.match('/index.html')))
    );
    return;
  }

  if (!/^\/(?:css|js|components|icons|teams_logos|competition_logos|channel_logos|people_icon)\//.test(url.pathname)) return;
  event.respondWith(
    caches.match(req).then(hit => {
      const network = fetch(req).then(res => {
        if (res && res.ok && !/no-store|private/i.test(res.headers.get('Cache-Control') || '')) {
          if (res.ok && !/no-store|private/i.test(res.headers.get('Cache-Control') || '')) {
            const copy = res.clone();
            caches.open(CACHE_VERSION).then(c => c.put(req, copy));
          }
        }
        return res;
      }).catch(() => hit);
      return hit || network;
    })
  );
});


