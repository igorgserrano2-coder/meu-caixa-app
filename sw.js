const PREFIXO = "meu-caixa-paginas:";
const CACHE = PREFIXO + "34b1bfd67d27";
const ARQUIVOS = ["./static/7a28789c966d/bootstrap.min.css", "./static/7a28789c966d/bootstrap-LICENSE.txt", "./static/7a28789c966d/estilo.css", "./static/7a28789c966d/pages.css", "./static/7a28789c966d/pages.mjs", "./static/7a28789c966d/aparencia.mjs", "./static/7a28789c966d/bancos.mjs", "./static/7a28789c966d/conexao.mjs", "./static/7a28789c966d/frase.mjs", "./static/7a28789c966d/gestao.mjs", "./static/7a28789c966d/recursos.mjs", "./static/7a28789c966d/relatorios.mjs", "./static/7a28789c966d/voz.mjs", "./static/7a28789c966d/transcrever.worker.mjs", "./static/7a28789c966d/icone-192.png", "./static/7a28789c966d/icone-512.png", "./index.html", "./manifest.webmanifest"];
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
