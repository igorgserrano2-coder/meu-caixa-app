const PREFIXO = "meu-caixa-paginas:";
const CACHE = PREFIXO + "bea138badc2d";
const ARQUIVOS = ["./static/70a5954ae2d5/bootstrap.min.css", "./static/70a5954ae2d5/bootstrap-LICENSE.txt", "./static/70a5954ae2d5/estilo.css", "./static/70a5954ae2d5/pages.css", "./static/70a5954ae2d5/pages.mjs", "./static/70a5954ae2d5/acesso.mjs", "./static/70a5954ae2d5/aparencia.mjs", "./static/70a5954ae2d5/assinaturas.mjs", "./static/70a5954ae2d5/backup.mjs", "./static/70a5954ae2d5/bancos.mjs", "./static/70a5954ae2d5/calculadora.mjs", "./static/70a5954ae2d5/carteira-investimentos.mjs", "./static/70a5954ae2d5/central-faturas.mjs", "./static/70a5954ae2d5/comprovantes.mjs", "./static/70a5954ae2d5/conciliacao.mjs", "./static/70a5954ae2d5/conexao.mjs", "./static/70a5954ae2d5/contas-futuras.mjs", "./static/70a5954ae2d5/cores-banco.mjs", "./static/70a5954ae2d5/frase.mjs", "./static/70a5954ae2d5/gestao.mjs", "./static/70a5954ae2d5/investimentos.mjs", "./static/70a5954ae2d5/historico.mjs", "./static/70a5954ae2d5/previsao.mjs", "./static/70a5954ae2d5/recursos.mjs", "./static/70a5954ae2d5/relatorios.mjs", "./static/70a5954ae2d5/resumo-graficos.mjs", "./static/70a5954ae2d5/voz.mjs", "./static/70a5954ae2d5/transcrever.worker.mjs", "./static/70a5954ae2d5/icone-192.png", "./static/70a5954ae2d5/icone-512.png", "./index.html", "./manifest.webmanifest"];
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
