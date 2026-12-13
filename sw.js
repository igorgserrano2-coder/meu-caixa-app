const PREFIXO = "meu-caixa-paginas:";
const CACHE = PREFIXO + "21413e9c9f96";
const ARQUIVOS = ["./static/8c73ae433ce5/bootstrap.min.css", "./static/8c73ae433ce5/bootstrap-LICENSE.txt", "./static/8c73ae433ce5/estilo.css", "./static/8c73ae433ce5/pages.css", "./static/8c73ae433ce5/pages.mjs", "./static/8c73ae433ce5/acesso.mjs", "./static/8c73ae433ce5/aparencia.mjs", "./static/8c73ae433ce5/assinaturas.mjs", "./static/8c73ae433ce5/backup.mjs", "./static/8c73ae433ce5/bancos.mjs", "./static/8c73ae433ce5/central-faturas.mjs", "./static/8c73ae433ce5/comprovantes.mjs", "./static/8c73ae433ce5/conciliacao.mjs", "./static/8c73ae433ce5/conexao.mjs", "./static/8c73ae433ce5/contas-futuras.mjs", "./static/8c73ae433ce5/cores-banco.mjs", "./static/8c73ae433ce5/frase.mjs", "./static/8c73ae433ce5/gestao.mjs", "./static/8c73ae433ce5/historico.mjs", "./static/8c73ae433ce5/previsao.mjs", "./static/8c73ae433ce5/recursos.mjs", "./static/8c73ae433ce5/relatorios.mjs", "./static/8c73ae433ce5/resumo-graficos.mjs", "./static/8c73ae433ce5/voz.mjs", "./static/8c73ae433ce5/transcrever.worker.mjs", "./static/8c73ae433ce5/icone-192.png", "./static/8c73ae433ce5/icone-512.png", "./index.html", "./manifest.webmanifest"];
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
