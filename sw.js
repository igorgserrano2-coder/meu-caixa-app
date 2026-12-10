const PREFIXO = "meu-caixa-paginas:";
const CACHE = PREFIXO + "7f3f75ddf0d6";
const ARQUIVOS = ["./static/d19416bd1f25/bootstrap.min.css", "./static/d19416bd1f25/bootstrap-LICENSE.txt", "./static/d19416bd1f25/estilo.css", "./static/d19416bd1f25/pages.css", "./static/d19416bd1f25/pages.mjs", "./static/d19416bd1f25/acesso.mjs", "./static/d19416bd1f25/aparencia.mjs", "./static/d19416bd1f25/assinaturas.mjs", "./static/d19416bd1f25/backup.mjs", "./static/d19416bd1f25/bancos.mjs", "./static/d19416bd1f25/central-faturas.mjs", "./static/d19416bd1f25/comprovantes.mjs", "./static/d19416bd1f25/conciliacao.mjs", "./static/d19416bd1f25/conexao.mjs", "./static/d19416bd1f25/contas-futuras.mjs", "./static/d19416bd1f25/cores-banco.mjs", "./static/d19416bd1f25/frase.mjs", "./static/d19416bd1f25/gestao.mjs", "./static/d19416bd1f25/historico.mjs", "./static/d19416bd1f25/previsao.mjs", "./static/d19416bd1f25/recursos.mjs", "./static/d19416bd1f25/relatorios.mjs", "./static/d19416bd1f25/resumo-graficos.mjs", "./static/d19416bd1f25/voz.mjs", "./static/d19416bd1f25/transcrever.worker.mjs", "./static/d19416bd1f25/icone-192.png", "./static/d19416bd1f25/icone-512.png", "./index.html", "./manifest.webmanifest"];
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
