const PREFIXO = "meu-caixa-paginas:";
const CACHE = PREFIXO + "d33cba2c9a12";
const ARQUIVOS = ["./static/9910a33f2f4c/bootstrap.min.css", "./static/9910a33f2f4c/bootstrap-LICENSE.txt", "./static/9910a33f2f4c/estilo.css", "./static/9910a33f2f4c/pages.css", "./static/9910a33f2f4c/pages.mjs", "./static/9910a33f2f4c/acesso.mjs", "./static/9910a33f2f4c/aparencia.mjs", "./static/9910a33f2f4c/assinaturas.mjs", "./static/9910a33f2f4c/backup.mjs", "./static/9910a33f2f4c/bancos.mjs", "./static/9910a33f2f4c/central-faturas.mjs", "./static/9910a33f2f4c/comprovantes.mjs", "./static/9910a33f2f4c/conciliacao.mjs", "./static/9910a33f2f4c/conexao.mjs", "./static/9910a33f2f4c/contas-futuras.mjs", "./static/9910a33f2f4c/cores-banco.mjs", "./static/9910a33f2f4c/frase.mjs", "./static/9910a33f2f4c/gestao.mjs", "./static/9910a33f2f4c/historico.mjs", "./static/9910a33f2f4c/previsao.mjs", "./static/9910a33f2f4c/recursos.mjs", "./static/9910a33f2f4c/relatorios.mjs", "./static/9910a33f2f4c/resumo-graficos.mjs", "./static/9910a33f2f4c/voz.mjs", "./static/9910a33f2f4c/transcrever.worker.mjs", "./static/9910a33f2f4c/icone-192.png", "./static/9910a33f2f4c/icone-512.png", "./index.html", "./manifest.webmanifest"];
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
