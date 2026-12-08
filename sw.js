const PREFIXO = "meu-caixa-paginas:";
const CACHE = PREFIXO + "15b02cab2404";
const ARQUIVOS = ["./static/654ad8edee0e/bootstrap.min.css", "./static/654ad8edee0e/bootstrap-LICENSE.txt", "./static/654ad8edee0e/estilo.css", "./static/654ad8edee0e/pages.css", "./static/654ad8edee0e/pages.mjs", "./static/654ad8edee0e/acesso.mjs", "./static/654ad8edee0e/aparencia.mjs", "./static/654ad8edee0e/backup.mjs", "./static/654ad8edee0e/bancos.mjs", "./static/654ad8edee0e/central-faturas.mjs", "./static/654ad8edee0e/conciliacao.mjs", "./static/654ad8edee0e/conexao.mjs", "./static/654ad8edee0e/contas-futuras.mjs", "./static/654ad8edee0e/cores-banco.mjs", "./static/654ad8edee0e/frase.mjs", "./static/654ad8edee0e/gestao.mjs", "./static/654ad8edee0e/recursos.mjs", "./static/654ad8edee0e/relatorios.mjs", "./static/654ad8edee0e/resumo-graficos.mjs", "./static/654ad8edee0e/voz.mjs", "./static/654ad8edee0e/transcrever.worker.mjs", "./static/654ad8edee0e/icone-192.png", "./static/654ad8edee0e/icone-512.png", "./index.html", "./manifest.webmanifest"];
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
