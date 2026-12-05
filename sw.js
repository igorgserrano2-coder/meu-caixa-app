const PREFIXO = "meu-caixa-paginas:";
const CACHE = PREFIXO + "d1d8df88d91f";
const ARQUIVOS = ["./static/c9ddbf2edd8d/bootstrap.min.css", "./static/c9ddbf2edd8d/bootstrap-LICENSE.txt", "./static/c9ddbf2edd8d/estilo.css", "./static/c9ddbf2edd8d/pages.css", "./static/c9ddbf2edd8d/pages.mjs", "./static/c9ddbf2edd8d/acesso.mjs", "./static/c9ddbf2edd8d/aparencia.mjs", "./static/c9ddbf2edd8d/bancos.mjs", "./static/c9ddbf2edd8d/central-faturas.mjs", "./static/c9ddbf2edd8d/conexao.mjs", "./static/c9ddbf2edd8d/contas-futuras.mjs", "./static/c9ddbf2edd8d/cores-banco.mjs", "./static/c9ddbf2edd8d/frase.mjs", "./static/c9ddbf2edd8d/gestao.mjs", "./static/c9ddbf2edd8d/recursos.mjs", "./static/c9ddbf2edd8d/relatorios.mjs", "./static/c9ddbf2edd8d/voz.mjs", "./static/c9ddbf2edd8d/transcrever.worker.mjs", "./static/c9ddbf2edd8d/icone-192.png", "./static/c9ddbf2edd8d/icone-512.png", "./index.html", "./manifest.webmanifest"];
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
