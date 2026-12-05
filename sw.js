const PREFIXO = "meu-caixa-paginas:";
const CACHE = PREFIXO + "11102ca8626e";
const ARQUIVOS = ["./static/ba28434fe12e/bootstrap.min.css", "./static/ba28434fe12e/bootstrap-LICENSE.txt", "./static/ba28434fe12e/estilo.css", "./static/ba28434fe12e/pages.css", "./static/ba28434fe12e/pages.mjs", "./static/ba28434fe12e/acesso.mjs", "./static/ba28434fe12e/aparencia.mjs", "./static/ba28434fe12e/backup.mjs", "./static/ba28434fe12e/bancos.mjs", "./static/ba28434fe12e/central-faturas.mjs", "./static/ba28434fe12e/conexao.mjs", "./static/ba28434fe12e/contas-futuras.mjs", "./static/ba28434fe12e/cores-banco.mjs", "./static/ba28434fe12e/frase.mjs", "./static/ba28434fe12e/gestao.mjs", "./static/ba28434fe12e/recursos.mjs", "./static/ba28434fe12e/relatorios.mjs", "./static/ba28434fe12e/resumo-graficos.mjs", "./static/ba28434fe12e/voz.mjs", "./static/ba28434fe12e/transcrever.worker.mjs", "./static/ba28434fe12e/icone-192.png", "./static/ba28434fe12e/icone-512.png", "./index.html", "./manifest.webmanifest"];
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
