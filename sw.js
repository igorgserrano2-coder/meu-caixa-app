const PREFIXO = "meu-caixa-paginas:";
const CACHE = PREFIXO + "7eb11bb4ffdf";
const ARQUIVOS = ["./static/803c25eeda3e/bootstrap.min.css", "./static/803c25eeda3e/bootstrap-LICENSE.txt", "./static/803c25eeda3e/estilo.css", "./static/803c25eeda3e/pages.css", "./static/803c25eeda3e/pages.mjs", "./static/803c25eeda3e/aparencia.mjs", "./static/803c25eeda3e/bancos.mjs", "./static/803c25eeda3e/conexao.mjs", "./static/803c25eeda3e/frase.mjs", "./static/803c25eeda3e/gestao.mjs", "./static/803c25eeda3e/recursos.mjs", "./static/803c25eeda3e/relatorios.mjs", "./static/803c25eeda3e/voz.mjs", "./static/803c25eeda3e/transcrever.worker.mjs", "./static/803c25eeda3e/icone-192.png", "./static/803c25eeda3e/icone-512.png", "./index.html", "./manifest.webmanifest"];
const escopo = new URL(self.registration.scope);
const arquivosCacheados = new Set(ARQUIVOS.map((path) => new URL(path, escopo).href));

self.addEventListener("install", (evento) => {
  evento.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(ARQUIVOS)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (evento) => {
  evento.waitUntil(caches.keys().then((chaves) => Promise.all(chaves.filter(
    (nome) => nome.startsWith(PREFIXO) && nome !== CACHE
  ).map((nome) => caches.delete(nome)))).then(() => self.clients.claim()));
});

self.addEventListener("fetch", (evento) => {
  const { request } = evento;
  const endereco = new URL(request.url);
  if (request.method !== "GET" || !endereco.href.startsWith(escopo.href)) return;
  if (request.mode === "navigate") {
    evento.respondWith(fetch(request).catch(() => caches.open(CACHE).then((cache) => cache.match("./index.html"))));
    return;
  }
  if (arquivosCacheados.has(endereco.href)) {
    evento.respondWith(caches.open(CACHE).then(async (cache) => (await cache.match(request)) || fetch(request)));
  }
});
