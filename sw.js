const PREFIXO = "meu-caixa-paginas:";
const CACHE = PREFIXO + "8e6936ec1a14";
const ARQUIVOS = ["./static/33a88c41208e/bootstrap.min.css", "./static/33a88c41208e/bootstrap-LICENSE.txt", "./static/33a88c41208e/estilo.css", "./static/33a88c41208e/pages.css", "./static/33a88c41208e/pages.mjs", "./static/33a88c41208e/aparencia.mjs", "./static/33a88c41208e/bancos.mjs", "./static/33a88c41208e/conexao.mjs", "./static/33a88c41208e/frase.mjs", "./static/33a88c41208e/gestao.mjs", "./static/33a88c41208e/recursos.mjs", "./static/33a88c41208e/relatorios.mjs", "./static/33a88c41208e/voz.mjs", "./static/33a88c41208e/transcrever.worker.mjs", "./static/33a88c41208e/icone-192.png", "./static/33a88c41208e/icone-512.png", "./index.html", "./manifest.webmanifest"];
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
