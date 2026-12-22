/* Service Worker — Sky Redmine Workspace (PWA com estratégia network-first segura) */
const CACHE = 'sky-redmine-v6';
const STATIC_ASSETS = [
  '/',
  '/index.html',
  '/favicon.svg',
  '/manifest.json',
  '/tailwind.css?v=20261222-1',
  '/interface.css?v=20261222-1',
  '/comum.js?v=20261222-1',
  '/interface.js?v=20261222-1',
  '/router.js?v=20261222-1'
];

const STATIC_EXT_RE = /\.(?:css|js|svg|png|ico|json|html)$/i;

self.addEventListener('install', event => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE).then(cache =>
      Promise.allSettled(STATIC_ASSETS.map(url => cache.add(url)))
    )
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const destino = (event.notification.data && event.notification.data.url) || '/minhas-tarefas';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(clientes => {
      for (const cliente of clientes) {
        if (cliente.url && cliente.url.startsWith(self.location.origin)) {
          if ('focus' in cliente) cliente.focus();
          if ('navigate' in cliente) {
            return cliente.navigate(destino).catch(() => {});
          }
          return cliente;
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(destino);
      }
    })
  );
});

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  // Nunca interceptar rotas de API dinâmicas ou SSE
  if (url.pathname === '/qs/eventos' || url.pathname === '/cronometro/eventos') return;
  const ehNavegacao = event.request.mode === 'navigate';
  const ehEstatico = STATIC_EXT_RE.test(url.pathname) || url.pathname === '/';
  if (!ehNavegacao && !ehEstatico) return;

  // Network-first: sempre entrega a versão mais recente do servidor local; usa cache só offline
  event.respondWith(
    fetch(event.request)
      .then(resposta => {
        if (resposta && resposta.ok && resposta.type === 'basic') {
          const copia = resposta.clone();
          caches.open(CACHE).then(cache => cache.put(event.request, copia)).catch(() => {});
        }
        return resposta;
      })
      .catch(() => caches.match(event.request).then(cached => cached || caches.match('/index.html')))
  );
});
