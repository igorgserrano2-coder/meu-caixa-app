const PREFIXO = "meu-caixa-paginas:";
const CACHE = PREFIXO + "25c3670770f3";
const ARQUIVOS = ["./static/f813fa01472f/bootstrap.min.css", "./static/f813fa01472f/bootstrap-LICENSE.txt", "./static/f813fa01472f/estilo.css", "./static/f813fa01472f/pages.css", "./static/f813fa01472f/pages.mjs", "./static/f813fa01472f/acesso.mjs", "./static/f813fa01472f/aparencia.mjs", "./static/f813fa01472f/backup.mjs", "./static/f813fa01472f/bancos.mjs", "./static/f813fa01472f/central-faturas.mjs", "./static/f813fa01472f/conciliacao.mjs", "./static/f813fa01472f/conexao.mjs", "./static/f813fa01472f/contas-futuras.mjs", "./static/f813fa01472f/cores-banco.mjs", "./static/f813fa01472f/frase.mjs", "./static/f813fa01472f/gestao.mjs", "./static/f813fa01472f/recursos.mjs", "./static/f813fa01472f/relatorios.mjs", "./static/f813fa01472f/resumo-graficos.mjs", "./static/f813fa01472f/voz.mjs", "./static/f813fa01472f/transcrever.worker.mjs", "./static/f813fa01472f/icone-192.png", "./static/f813fa01472f/icone-512.png", "./index.html", "./manifest.webmanifest"];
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
