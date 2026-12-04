const PREFIXO = "meu-caixa-paginas:";
const CACHE = PREFIXO + "12f6984137c7";
const ARQUIVOS = ["./static/fac98b88095f/bootstrap.min.css", "./static/fac98b88095f/bootstrap-LICENSE.txt", "./static/fac98b88095f/estilo.css", "./static/fac98b88095f/pages.css", "./static/fac98b88095f/pages.mjs", "./static/fac98b88095f/aparencia.mjs", "./static/fac98b88095f/bancos.mjs", "./static/fac98b88095f/central-faturas.mjs", "./static/fac98b88095f/conexao.mjs", "./static/fac98b88095f/cores-banco.mjs", "./static/fac98b88095f/frase.mjs", "./static/fac98b88095f/gestao.mjs", "./static/fac98b88095f/recursos.mjs", "./static/fac98b88095f/relatorios.mjs", "./static/fac98b88095f/voz.mjs", "./static/fac98b88095f/transcrever.worker.mjs", "./static/fac98b88095f/icone-192.png", "./static/fac98b88095f/icone-512.png", "./index.html", "./manifest.webmanifest"];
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
