const PREFIXO = "meu-caixa-paginas:";
const CACHE = PREFIXO + "08d70145d7bc";
const ARQUIVOS = ["./static/beb8f10be654/bootstrap.min.css", "./static/beb8f10be654/bootstrap-LICENSE.txt", "./static/beb8f10be654/estilo.css", "./static/beb8f10be654/pages.css", "./static/beb8f10be654/pages.mjs", "./static/beb8f10be654/acesso.mjs", "./static/beb8f10be654/aparencia.mjs", "./static/beb8f10be654/backup.mjs", "./static/beb8f10be654/bancos.mjs", "./static/beb8f10be654/central-faturas.mjs", "./static/beb8f10be654/conexao.mjs", "./static/beb8f10be654/contas-futuras.mjs", "./static/beb8f10be654/cores-banco.mjs", "./static/beb8f10be654/frase.mjs", "./static/beb8f10be654/gestao.mjs", "./static/beb8f10be654/recursos.mjs", "./static/beb8f10be654/relatorios.mjs", "./static/beb8f10be654/voz.mjs", "./static/beb8f10be654/transcrever.worker.mjs", "./static/beb8f10be654/icone-192.png", "./static/beb8f10be654/icone-512.png", "./index.html", "./manifest.webmanifest"];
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
