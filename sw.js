const PREFIXO = "meu-caixa-paginas:";
const CACHE = PREFIXO + "6e16f2030db0";
const ARQUIVOS = ["./static/44d2751d15fc/bootstrap.min.css", "./static/44d2751d15fc/bootstrap-LICENSE.txt", "./static/44d2751d15fc/estilo.css", "./static/44d2751d15fc/pages.css", "./static/44d2751d15fc/pages.mjs", "./static/44d2751d15fc/acesso.mjs", "./static/44d2751d15fc/aparencia.mjs", "./static/44d2751d15fc/assinaturas.mjs", "./static/44d2751d15fc/backup.mjs", "./static/44d2751d15fc/bancos.mjs", "./static/44d2751d15fc/central-faturas.mjs", "./static/44d2751d15fc/comprovantes.mjs", "./static/44d2751d15fc/conciliacao.mjs", "./static/44d2751d15fc/conexao.mjs", "./static/44d2751d15fc/contas-futuras.mjs", "./static/44d2751d15fc/cores-banco.mjs", "./static/44d2751d15fc/frase.mjs", "./static/44d2751d15fc/gestao.mjs", "./static/44d2751d15fc/historico.mjs", "./static/44d2751d15fc/previsao.mjs", "./static/44d2751d15fc/recursos.mjs", "./static/44d2751d15fc/relatorios.mjs", "./static/44d2751d15fc/resumo-graficos.mjs", "./static/44d2751d15fc/voz.mjs", "./static/44d2751d15fc/transcrever.worker.mjs", "./static/44d2751d15fc/icone-192.png", "./static/44d2751d15fc/icone-512.png", "./index.html", "./manifest.webmanifest"];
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
