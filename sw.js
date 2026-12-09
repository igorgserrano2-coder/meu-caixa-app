const PREFIXO = "meu-caixa-paginas:";
const CACHE = PREFIXO + "79aa20679ceb";
const ARQUIVOS = ["./static/6aef989db72e/bootstrap.min.css", "./static/6aef989db72e/bootstrap-LICENSE.txt", "./static/6aef989db72e/estilo.css", "./static/6aef989db72e/pages.css", "./static/6aef989db72e/pages.mjs", "./static/6aef989db72e/acesso.mjs", "./static/6aef989db72e/aparencia.mjs", "./static/6aef989db72e/assinaturas.mjs", "./static/6aef989db72e/backup.mjs", "./static/6aef989db72e/bancos.mjs", "./static/6aef989db72e/central-faturas.mjs", "./static/6aef989db72e/comprovantes.mjs", "./static/6aef989db72e/conciliacao.mjs", "./static/6aef989db72e/conexao.mjs", "./static/6aef989db72e/contas-futuras.mjs", "./static/6aef989db72e/cores-banco.mjs", "./static/6aef989db72e/frase.mjs", "./static/6aef989db72e/gestao.mjs", "./static/6aef989db72e/historico.mjs", "./static/6aef989db72e/previsao.mjs", "./static/6aef989db72e/recursos.mjs", "./static/6aef989db72e/relatorios.mjs", "./static/6aef989db72e/resumo-graficos.mjs", "./static/6aef989db72e/voz.mjs", "./static/6aef989db72e/transcrever.worker.mjs", "./static/6aef989db72e/icone-192.png", "./static/6aef989db72e/icone-512.png", "./index.html", "./manifest.webmanifest"];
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
