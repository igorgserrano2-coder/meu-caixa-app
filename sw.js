const PREFIXO = "meu-caixa-paginas:";
const CACHE = PREFIXO + "a3cf1310e3e5";
const ARQUIVOS = ["./static/daa8eb74f970/bootstrap.min.css", "./static/daa8eb74f970/bootstrap-LICENSE.txt", "./static/daa8eb74f970/estilo.css", "./static/daa8eb74f970/pages.css", "./static/daa8eb74f970/pages.mjs", "./static/daa8eb74f970/acesso.mjs", "./static/daa8eb74f970/aparencia.mjs", "./static/daa8eb74f970/backup.mjs", "./static/daa8eb74f970/bancos.mjs", "./static/daa8eb74f970/central-faturas.mjs", "./static/daa8eb74f970/conexao.mjs", "./static/daa8eb74f970/contas-futuras.mjs", "./static/daa8eb74f970/cores-banco.mjs", "./static/daa8eb74f970/frase.mjs", "./static/daa8eb74f970/gestao.mjs", "./static/daa8eb74f970/recursos.mjs", "./static/daa8eb74f970/relatorios.mjs", "./static/daa8eb74f970/resumo-graficos.mjs", "./static/daa8eb74f970/voz.mjs", "./static/daa8eb74f970/transcrever.worker.mjs", "./static/daa8eb74f970/icone-192.png", "./static/daa8eb74f970/icone-512.png", "./index.html", "./manifest.webmanifest"];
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
