const PREFIXO = "meu-caixa-paginas:";
const CACHE = PREFIXO + "02d3b137de25";
const ARQUIVOS = ["./static/5996ec75c2a8/bootstrap.min.css", "./static/5996ec75c2a8/bootstrap-LICENSE.txt", "./static/5996ec75c2a8/estilo.css", "./static/5996ec75c2a8/pages.css", "./static/5996ec75c2a8/pages.mjs", "./static/5996ec75c2a8/acesso.mjs", "./static/5996ec75c2a8/aparencia.mjs", "./static/5996ec75c2a8/assinaturas.mjs", "./static/5996ec75c2a8/backup.mjs", "./static/5996ec75c2a8/bancos.mjs", "./static/5996ec75c2a8/central-faturas.mjs", "./static/5996ec75c2a8/comprovantes.mjs", "./static/5996ec75c2a8/conciliacao.mjs", "./static/5996ec75c2a8/conexao.mjs", "./static/5996ec75c2a8/contas-futuras.mjs", "./static/5996ec75c2a8/cores-banco.mjs", "./static/5996ec75c2a8/frase.mjs", "./static/5996ec75c2a8/gestao.mjs", "./static/5996ec75c2a8/historico.mjs", "./static/5996ec75c2a8/previsao.mjs", "./static/5996ec75c2a8/recursos.mjs", "./static/5996ec75c2a8/relatorios.mjs", "./static/5996ec75c2a8/resumo-graficos.mjs", "./static/5996ec75c2a8/voz.mjs", "./static/5996ec75c2a8/transcrever.worker.mjs", "./static/5996ec75c2a8/icone-192.png", "./static/5996ec75c2a8/icone-512.png", "./index.html", "./manifest.webmanifest"];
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
