const PREFIXO = "meu-caixa-paginas:";
const CACHE = PREFIXO + "2f317b4d269f";
const ARQUIVOS = ["./static/ce6a6ebcbc25/bootstrap.min.css", "./static/ce6a6ebcbc25/bootstrap-LICENSE.txt", "./static/ce6a6ebcbc25/estilo.css", "./static/ce6a6ebcbc25/pages.css", "./static/ce6a6ebcbc25/pages.mjs", "./static/ce6a6ebcbc25/aparencia.mjs", "./static/ce6a6ebcbc25/bancos.mjs", "./static/ce6a6ebcbc25/conexao.mjs", "./static/ce6a6ebcbc25/frase.mjs", "./static/ce6a6ebcbc25/gestao.mjs", "./static/ce6a6ebcbc25/recursos.mjs", "./static/ce6a6ebcbc25/relatorios.mjs", "./static/ce6a6ebcbc25/voz.mjs", "./static/ce6a6ebcbc25/transcrever.worker.mjs", "./static/ce6a6ebcbc25/icone-192.png", "./static/ce6a6ebcbc25/icone-512.png", "./index.html", "./manifest.webmanifest"];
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
    evento.respondWith(fetch(request, { cache: "no-store" })
      .catch(() => caches.open(CACHE).then((cache) => cache.match("./index.html"))));
    return;
  }
  if (arquivosCacheados.has(endereco.href)) {
    evento.respondWith(caches.open(CACHE).then(async (cache) => (await cache.match(request)) || fetch(request)));
  }
});
