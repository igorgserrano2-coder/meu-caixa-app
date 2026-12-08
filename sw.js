const PREFIXO = "meu-caixa-paginas:";
const CACHE = PREFIXO + "ac1d2f636352";
const ARQUIVOS = ["./static/c0bdd36e02e5/bootstrap.min.css", "./static/c0bdd36e02e5/bootstrap-LICENSE.txt", "./static/c0bdd36e02e5/estilo.css", "./static/c0bdd36e02e5/pages.css", "./static/c0bdd36e02e5/pages.mjs", "./static/c0bdd36e02e5/acesso.mjs", "./static/c0bdd36e02e5/aparencia.mjs", "./static/c0bdd36e02e5/backup.mjs", "./static/c0bdd36e02e5/bancos.mjs", "./static/c0bdd36e02e5/central-faturas.mjs", "./static/c0bdd36e02e5/conexao.mjs", "./static/c0bdd36e02e5/contas-futuras.mjs", "./static/c0bdd36e02e5/cores-banco.mjs", "./static/c0bdd36e02e5/frase.mjs", "./static/c0bdd36e02e5/gestao.mjs", "./static/c0bdd36e02e5/recursos.mjs", "./static/c0bdd36e02e5/relatorios.mjs", "./static/c0bdd36e02e5/resumo-graficos.mjs", "./static/c0bdd36e02e5/voz.mjs", "./static/c0bdd36e02e5/transcrever.worker.mjs", "./static/c0bdd36e02e5/icone-192.png", "./static/c0bdd36e02e5/icone-512.png", "./index.html", "./manifest.webmanifest"];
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
