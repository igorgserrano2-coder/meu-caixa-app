const PREFIXO = "meu-caixa-paginas:";
const CACHE = PREFIXO + "d5651973b253";
const ARQUIVOS = ["./static/17da9d4e05a1/bootstrap.min.css", "./static/17da9d4e05a1/bootstrap-LICENSE.txt", "./static/17da9d4e05a1/estilo.css", "./static/17da9d4e05a1/pages.css", "./static/17da9d4e05a1/pages.mjs", "./static/17da9d4e05a1/acesso.mjs", "./static/17da9d4e05a1/aparencia.mjs", "./static/17da9d4e05a1/assinaturas.mjs", "./static/17da9d4e05a1/backup.mjs", "./static/17da9d4e05a1/bancos.mjs", "./static/17da9d4e05a1/central-faturas.mjs", "./static/17da9d4e05a1/comprovantes.mjs", "./static/17da9d4e05a1/conciliacao.mjs", "./static/17da9d4e05a1/conexao.mjs", "./static/17da9d4e05a1/contas-futuras.mjs", "./static/17da9d4e05a1/cores-banco.mjs", "./static/17da9d4e05a1/frase.mjs", "./static/17da9d4e05a1/gestao.mjs", "./static/17da9d4e05a1/historico.mjs", "./static/17da9d4e05a1/previsao.mjs", "./static/17da9d4e05a1/recursos.mjs", "./static/17da9d4e05a1/relatorios.mjs", "./static/17da9d4e05a1/resumo-graficos.mjs", "./static/17da9d4e05a1/voz.mjs", "./static/17da9d4e05a1/transcrever.worker.mjs", "./static/17da9d4e05a1/icone-192.png", "./static/17da9d4e05a1/icone-512.png", "./index.html", "./manifest.webmanifest"];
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
