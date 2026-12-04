const PREFIXO = "meu-caixa-paginas:";
const CACHE = PREFIXO + "886afe64ecb3";
const ARQUIVOS = ["./static/d674b3fc9ca8/bootstrap.min.css", "./static/d674b3fc9ca8/bootstrap-LICENSE.txt", "./static/d674b3fc9ca8/estilo.css", "./static/d674b3fc9ca8/pages.css", "./static/d674b3fc9ca8/pages.mjs", "./static/d674b3fc9ca8/aparencia.mjs", "./static/d674b3fc9ca8/bancos.mjs", "./static/d674b3fc9ca8/conexao.mjs", "./static/d674b3fc9ca8/cores-banco.mjs", "./static/d674b3fc9ca8/frase.mjs", "./static/d674b3fc9ca8/gestao.mjs", "./static/d674b3fc9ca8/recursos.mjs", "./static/d674b3fc9ca8/relatorios.mjs", "./static/d674b3fc9ca8/voz.mjs", "./static/d674b3fc9ca8/transcrever.worker.mjs", "./static/d674b3fc9ca8/icone-192.png", "./static/d674b3fc9ca8/icone-512.png", "./index.html", "./manifest.webmanifest"];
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
