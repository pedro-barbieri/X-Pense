// X-Pense: guarda os arquivos do app para abrir rápido e funcionar sem internet (com os últimos dados).
const VERSAO = 'xpense-v10';
const ARQUIVOS = ['./', 'index.html', 'config.js', 'manifest.webmanifest', 'icone-roxo-192.png', 'icone-roxo-512.png', 'icone-roxo-180.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(VERSAO).then(c => c.addAll(ARQUIVOS)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSAO).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== self.location.origin) return; // servidor (Apps Script) sempre pela rede
  // rede primeiro (pega atualizações), arquivo guardado se estiver sem internet
  e.respondWith(fetch(e.request).then(r => { if (r.ok) { const c = r.clone(); caches.open(VERSAO).then(k => k.put(e.request, c)); } return r; })
    .catch(() => caches.match(e.request).then(r => r || caches.match('index.html'))));
});

// Notificações: o aviso chega vazio e o texto é buscado no servidor do X-Pense.
async function cfg(k) { try { const r = await (await caches.open('xpense-cfg')).match(k); return r ? await r.text() : ''; } catch (e) { return ''; } }
self.addEventListener('push', e => {
  e.waitUntil((async () => {
    let itens = [];
    try {
      const api = await cfg('api'), sub = await self.registration.pushManager.getSubscription();
      if (api && sub) {
        const r = await fetch(api, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ fn: 'pushPendentes', args: [sub.endpoint] }) });
        const j = await r.json(); itens = (j && j.r && j.r.itens) || [];
      }
    } catch (err) {}
    if (!itens.length) itens = [{ t: 'X-Pense', b: 'Você tem novidades no app.', tela: '' }];
    const cor = (await cfg('cor')) || 'roxo';
    await Promise.all(itens.slice(-4).map((x, i) => self.registration.showNotification(x.t || 'X-Pense', {
      body: x.b || '', icon: 'icone-' + cor + '-192.png', badge: 'icone-' + cor + '-192.png',
      tag: 'xp-' + (x.em || Date.now()) + '-' + i, data: { tela: x.tela || '' }
    })));
  })());
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const tela = (e.notification.data && e.notification.data.tela) || '';
  const url = new URL('./' + (tela ? '?tela=' + tela : ''), self.registration.scope).href;
  e.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then(ws => {
    for (const w of ws) { if ('navigate' in w) return w.navigate(url).then(x => (x || w).focus()); }
    return clients.openWindow(url);
  }));
});
