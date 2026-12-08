const PREFIXO = "meu-caixa-paginas:";
const CACHE = PREFIXO + "7e31076287cf";
const ARQUIVOS = ["./static/3a0c55262aa7/bootstrap.min.css", "./static/3a0c55262aa7/bootstrap-LICENSE.txt", "./static/3a0c55262aa7/estilo.css", "./static/3a0c55262aa7/pages.css", "./static/3a0c55262aa7/pages.mjs", "./static/3a0c55262aa7/acesso.mjs", "./static/3a0c55262aa7/aparencia.mjs", "./static/3a0c55262aa7/backup.mjs", "./static/3a0c55262aa7/bancos.mjs", "./static/3a0c55262aa7/central-faturas.mjs", "./static/3a0c55262aa7/conexao.mjs", "./static/3a0c55262aa7/contas-futuras.mjs", "./static/3a0c55262aa7/cores-banco.mjs", "./static/3a0c55262aa7/frase.mjs", "./static/3a0c55262aa7/gestao.mjs", "./static/3a0c55262aa7/recursos.mjs", "./static/3a0c55262aa7/relatorios.mjs", "./static/3a0c55262aa7/resumo-graficos.mjs", "./static/3a0c55262aa7/voz.mjs", "./static/3a0c55262aa7/transcrever.worker.mjs", "./static/3a0c55262aa7/icone-192.png", "./static/3a0c55262aa7/icone-512.png", "./index.html", "./manifest.webmanifest"];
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
