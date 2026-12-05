const PREFIXO = "meu-caixa-paginas:";
const CACHE = PREFIXO + "931008b6954e";
const ARQUIVOS = ["./static/783288ba2951/bootstrap.min.css", "./static/783288ba2951/bootstrap-LICENSE.txt", "./static/783288ba2951/estilo.css", "./static/783288ba2951/pages.css", "./static/783288ba2951/pages.mjs", "./static/783288ba2951/acesso.mjs", "./static/783288ba2951/aparencia.mjs", "./static/783288ba2951/bancos.mjs", "./static/783288ba2951/central-faturas.mjs", "./static/783288ba2951/conexao.mjs", "./static/783288ba2951/contas-futuras.mjs", "./static/783288ba2951/cores-banco.mjs", "./static/783288ba2951/frase.mjs", "./static/783288ba2951/gestao.mjs", "./static/783288ba2951/recursos.mjs", "./static/783288ba2951/relatorios.mjs", "./static/783288ba2951/voz.mjs", "./static/783288ba2951/transcrever.worker.mjs", "./static/783288ba2951/icone-192.png", "./static/783288ba2951/icone-512.png", "./index.html", "./manifest.webmanifest"];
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
