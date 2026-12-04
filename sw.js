const PREFIXO = "meu-caixa-paginas:";
const CACHE = PREFIXO + "15eb285f2e7e";
const ARQUIVOS = ["./static/f3cb1276b93d/bootstrap.min.css", "./static/f3cb1276b93d/bootstrap-LICENSE.txt", "./static/f3cb1276b93d/estilo.css", "./static/f3cb1276b93d/pages.css", "./static/f3cb1276b93d/pages.mjs", "./static/f3cb1276b93d/aparencia.mjs", "./static/f3cb1276b93d/bancos.mjs", "./static/f3cb1276b93d/conexao.mjs", "./static/f3cb1276b93d/cores-banco.mjs", "./static/f3cb1276b93d/frase.mjs", "./static/f3cb1276b93d/gestao.mjs", "./static/f3cb1276b93d/recursos.mjs", "./static/f3cb1276b93d/relatorios.mjs", "./static/f3cb1276b93d/voz.mjs", "./static/f3cb1276b93d/transcrever.worker.mjs", "./static/f3cb1276b93d/icone-192.png", "./static/f3cb1276b93d/icone-512.png", "./index.html", "./manifest.webmanifest"];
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
