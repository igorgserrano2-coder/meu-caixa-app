const PREFIXO = "meu-caixa-paginas:";
const CACHE = PREFIXO + "ed79c2b956bf";
const ARQUIVOS = ["./static/27604a854bf2/bootstrap.min.css", "./static/27604a854bf2/bootstrap-LICENSE.txt", "./static/27604a854bf2/estilo.css", "./static/27604a854bf2/pages.css", "./static/27604a854bf2/pages.mjs", "./static/27604a854bf2/acesso.mjs", "./static/27604a854bf2/aparencia.mjs", "./static/27604a854bf2/assinaturas.mjs", "./static/27604a854bf2/backup.mjs", "./static/27604a854bf2/bancos.mjs", "./static/27604a854bf2/central-faturas.mjs", "./static/27604a854bf2/comprovantes.mjs", "./static/27604a854bf2/conciliacao.mjs", "./static/27604a854bf2/conexao.mjs", "./static/27604a854bf2/contas-futuras.mjs", "./static/27604a854bf2/cores-banco.mjs", "./static/27604a854bf2/frase.mjs", "./static/27604a854bf2/gestao.mjs", "./static/27604a854bf2/investimentos.mjs", "./static/27604a854bf2/historico.mjs", "./static/27604a854bf2/previsao.mjs", "./static/27604a854bf2/recursos.mjs", "./static/27604a854bf2/relatorios.mjs", "./static/27604a854bf2/resumo-graficos.mjs", "./static/27604a854bf2/voz.mjs", "./static/27604a854bf2/transcrever.worker.mjs", "./static/27604a854bf2/icone-192.png", "./static/27604a854bf2/icone-512.png", "./index.html", "./manifest.webmanifest"];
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
