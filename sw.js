const PREFIXO = "meu-caixa-paginas:";
const CACHE = PREFIXO + "bcb90d04b883";
const ARQUIVOS = ["./static/5b1014033527/bootstrap.min.css", "./static/5b1014033527/bootstrap-LICENSE.txt", "./static/5b1014033527/estilo.css", "./static/5b1014033527/pages.css", "./static/5b1014033527/pages.mjs", "./static/5b1014033527/acesso.mjs", "./static/5b1014033527/aparencia.mjs", "./static/5b1014033527/backup.mjs", "./static/5b1014033527/bancos.mjs", "./static/5b1014033527/central-faturas.mjs", "./static/5b1014033527/conexao.mjs", "./static/5b1014033527/contas-futuras.mjs", "./static/5b1014033527/cores-banco.mjs", "./static/5b1014033527/frase.mjs", "./static/5b1014033527/gestao.mjs", "./static/5b1014033527/recursos.mjs", "./static/5b1014033527/relatorios.mjs", "./static/5b1014033527/resumo-graficos.mjs", "./static/5b1014033527/voz.mjs", "./static/5b1014033527/transcrever.worker.mjs", "./static/5b1014033527/icone-192.png", "./static/5b1014033527/icone-512.png", "./index.html", "./manifest.webmanifest"];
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
