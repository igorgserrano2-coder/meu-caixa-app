const PREFIXO = "meu-caixa-paginas:";
const CACHE = PREFIXO + "62522c7a49b5";
const ARQUIVOS = ["./static/746d7302570b/bootstrap.min.css", "./static/746d7302570b/bootstrap-LICENSE.txt", "./static/746d7302570b/estilo.css", "./static/746d7302570b/pages.css", "./static/746d7302570b/pages.mjs", "./static/746d7302570b/acesso.mjs", "./static/746d7302570b/aparencia.mjs", "./static/746d7302570b/backup.mjs", "./static/746d7302570b/bancos.mjs", "./static/746d7302570b/central-faturas.mjs", "./static/746d7302570b/conexao.mjs", "./static/746d7302570b/contas-futuras.mjs", "./static/746d7302570b/cores-banco.mjs", "./static/746d7302570b/frase.mjs", "./static/746d7302570b/gestao.mjs", "./static/746d7302570b/recursos.mjs", "./static/746d7302570b/relatorios.mjs", "./static/746d7302570b/resumo-graficos.mjs", "./static/746d7302570b/voz.mjs", "./static/746d7302570b/transcrever.worker.mjs", "./static/746d7302570b/icone-192.png", "./static/746d7302570b/icone-512.png", "./index.html", "./manifest.webmanifest"];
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
