const PREFIXO = "meu-caixa-paginas:";
const CACHE = PREFIXO + "c8fb922d17d7";
const ARQUIVOS = ["./static/a59f2ba018d1/bootstrap.min.css", "./static/a59f2ba018d1/bootstrap-LICENSE.txt", "./static/a59f2ba018d1/estilo.css", "./static/a59f2ba018d1/pages.css", "./static/a59f2ba018d1/pages.mjs", "./static/a59f2ba018d1/aparencia.mjs", "./static/a59f2ba018d1/bancos.mjs", "./static/a59f2ba018d1/conexao.mjs", "./static/a59f2ba018d1/frase.mjs", "./static/a59f2ba018d1/gestao.mjs", "./static/a59f2ba018d1/recursos.mjs", "./static/a59f2ba018d1/relatorios.mjs", "./static/a59f2ba018d1/voz.mjs", "./static/a59f2ba018d1/transcrever.worker.mjs", "./static/a59f2ba018d1/icone-192.png", "./static/a59f2ba018d1/icone-512.png", "./index.html", "./manifest.webmanifest"];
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
