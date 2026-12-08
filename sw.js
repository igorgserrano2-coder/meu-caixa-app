const PREFIXO = "meu-caixa-paginas:";
const CACHE = PREFIXO + "ae3168eb1619";
const ARQUIVOS = ["./static/180213bf2b79/bootstrap.min.css", "./static/180213bf2b79/bootstrap-LICENSE.txt", "./static/180213bf2b79/estilo.css", "./static/180213bf2b79/pages.css", "./static/180213bf2b79/pages.mjs", "./static/180213bf2b79/acesso.mjs", "./static/180213bf2b79/aparencia.mjs", "./static/180213bf2b79/backup.mjs", "./static/180213bf2b79/bancos.mjs", "./static/180213bf2b79/central-faturas.mjs", "./static/180213bf2b79/conciliacao.mjs", "./static/180213bf2b79/conexao.mjs", "./static/180213bf2b79/contas-futuras.mjs", "./static/180213bf2b79/cores-banco.mjs", "./static/180213bf2b79/frase.mjs", "./static/180213bf2b79/gestao.mjs", "./static/180213bf2b79/historico.mjs", "./static/180213bf2b79/recursos.mjs", "./static/180213bf2b79/relatorios.mjs", "./static/180213bf2b79/resumo-graficos.mjs", "./static/180213bf2b79/voz.mjs", "./static/180213bf2b79/transcrever.worker.mjs", "./static/180213bf2b79/icone-192.png", "./static/180213bf2b79/icone-512.png", "./index.html", "./manifest.webmanifest"];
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
