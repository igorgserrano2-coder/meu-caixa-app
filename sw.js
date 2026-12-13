const PREFIXO = "meu-caixa-paginas:";
const CACHE = PREFIXO + "2503fed5af78";
const ARQUIVOS = ["./static/15ff83dc38ac/bootstrap.min.css", "./static/15ff83dc38ac/bootstrap-LICENSE.txt", "./static/15ff83dc38ac/estilo.css", "./static/15ff83dc38ac/pages.css", "./static/15ff83dc38ac/pages.mjs", "./static/15ff83dc38ac/acesso.mjs", "./static/15ff83dc38ac/aparencia.mjs", "./static/15ff83dc38ac/assinaturas.mjs", "./static/15ff83dc38ac/backup.mjs", "./static/15ff83dc38ac/bancos.mjs", "./static/15ff83dc38ac/central-faturas.mjs", "./static/15ff83dc38ac/comprovantes.mjs", "./static/15ff83dc38ac/conciliacao.mjs", "./static/15ff83dc38ac/conexao.mjs", "./static/15ff83dc38ac/contas-futuras.mjs", "./static/15ff83dc38ac/cores-banco.mjs", "./static/15ff83dc38ac/frase.mjs", "./static/15ff83dc38ac/gestao.mjs", "./static/15ff83dc38ac/historico.mjs", "./static/15ff83dc38ac/previsao.mjs", "./static/15ff83dc38ac/recursos.mjs", "./static/15ff83dc38ac/relatorios.mjs", "./static/15ff83dc38ac/resumo-graficos.mjs", "./static/15ff83dc38ac/voz.mjs", "./static/15ff83dc38ac/transcrever.worker.mjs", "./static/15ff83dc38ac/icone-192.png", "./static/15ff83dc38ac/icone-512.png", "./index.html", "./manifest.webmanifest"];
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
