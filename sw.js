const PREFIXO = "meu-caixa-paginas:";
const CACHE = PREFIXO + "5bbaea48490e";
const ARQUIVOS = ["./static/a348917f387d/bootstrap.min.css", "./static/a348917f387d/bootstrap-LICENSE.txt", "./static/a348917f387d/estilo.css", "./static/a348917f387d/pages.css", "./static/a348917f387d/pages.mjs", "./static/a348917f387d/aparencia.mjs", "./static/a348917f387d/bancos.mjs", "./static/a348917f387d/conexao.mjs", "./static/a348917f387d/frase.mjs", "./static/a348917f387d/gestao.mjs", "./static/a348917f387d/recursos.mjs", "./static/a348917f387d/relatorios.mjs", "./static/a348917f387d/voz.mjs", "./static/a348917f387d/transcrever.worker.mjs", "./static/a348917f387d/icone-192.png", "./static/a348917f387d/icone-512.png", "./index.html", "./manifest.webmanifest"];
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
