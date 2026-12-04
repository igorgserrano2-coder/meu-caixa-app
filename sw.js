const PREFIXO = "meu-caixa-paginas:";
const CACHE = PREFIXO + "f95edbc15ecd";
const ARQUIVOS = ["./static/717e092ac4d4/bootstrap.min.css", "./static/717e092ac4d4/bootstrap-LICENSE.txt", "./static/717e092ac4d4/estilo.css", "./static/717e092ac4d4/pages.css", "./static/717e092ac4d4/pages.mjs", "./static/717e092ac4d4/aparencia.mjs", "./static/717e092ac4d4/bancos.mjs", "./static/717e092ac4d4/conexao.mjs", "./static/717e092ac4d4/frase.mjs", "./static/717e092ac4d4/gestao.mjs", "./static/717e092ac4d4/recursos.mjs", "./static/717e092ac4d4/relatorios.mjs", "./static/717e092ac4d4/voz.mjs", "./static/717e092ac4d4/transcrever.worker.mjs", "./static/717e092ac4d4/icone-192.png", "./static/717e092ac4d4/icone-512.png", "./index.html", "./manifest.webmanifest"];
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
