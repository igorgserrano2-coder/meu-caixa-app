const PREFIXO = "meu-caixa-paginas:";
const CACHE = PREFIXO + "bb918eb46647";
const ARQUIVOS = ["./static/cfc94001864f/bootstrap.min.css", "./static/cfc94001864f/bootstrap-LICENSE.txt", "./static/cfc94001864f/estilo.css", "./static/cfc94001864f/pages.css", "./static/cfc94001864f/pages.mjs", "./static/cfc94001864f/acesso.mjs", "./static/cfc94001864f/aparencia.mjs", "./static/cfc94001864f/assinaturas.mjs", "./static/cfc94001864f/backup.mjs", "./static/cfc94001864f/bancos.mjs", "./static/cfc94001864f/central-faturas.mjs", "./static/cfc94001864f/comprovantes.mjs", "./static/cfc94001864f/conciliacao.mjs", "./static/cfc94001864f/conexao.mjs", "./static/cfc94001864f/contas-futuras.mjs", "./static/cfc94001864f/cores-banco.mjs", "./static/cfc94001864f/frase.mjs", "./static/cfc94001864f/gestao.mjs", "./static/cfc94001864f/historico.mjs", "./static/cfc94001864f/previsao.mjs", "./static/cfc94001864f/recursos.mjs", "./static/cfc94001864f/relatorios.mjs", "./static/cfc94001864f/resumo-graficos.mjs", "./static/cfc94001864f/voz.mjs", "./static/cfc94001864f/transcrever.worker.mjs", "./static/cfc94001864f/icone-192.png", "./static/cfc94001864f/icone-512.png", "./index.html", "./manifest.webmanifest"];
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
