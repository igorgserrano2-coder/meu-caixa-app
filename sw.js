const PREFIXO = "meu-caixa-paginas:";
const CACHE = PREFIXO + "f8d0d2a9a1a7";
const ARQUIVOS = ["./static/402d40302ced/bootstrap.min.css", "./static/402d40302ced/bootstrap-LICENSE.txt", "./static/402d40302ced/estilo.css", "./static/402d40302ced/pages.css", "./static/402d40302ced/pages.mjs", "./static/402d40302ced/acesso.mjs", "./static/402d40302ced/aparencia.mjs", "./static/402d40302ced/backup.mjs", "./static/402d40302ced/bancos.mjs", "./static/402d40302ced/central-faturas.mjs", "./static/402d40302ced/conexao.mjs", "./static/402d40302ced/contas-futuras.mjs", "./static/402d40302ced/cores-banco.mjs", "./static/402d40302ced/frase.mjs", "./static/402d40302ced/gestao.mjs", "./static/402d40302ced/recursos.mjs", "./static/402d40302ced/relatorios.mjs", "./static/402d40302ced/resumo-graficos.mjs", "./static/402d40302ced/voz.mjs", "./static/402d40302ced/transcrever.worker.mjs", "./static/402d40302ced/icone-192.png", "./static/402d40302ced/icone-512.png", "./index.html", "./manifest.webmanifest"];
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
