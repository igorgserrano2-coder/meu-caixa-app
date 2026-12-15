const PREFIXO = "meu-caixa-paginas:";
const CACHE = PREFIXO + "1126e181aba3";
const ARQUIVOS = ["./static/0ad3f4c9934e/bootstrap.min.css", "./static/0ad3f4c9934e/bootstrap-LICENSE.txt", "./static/0ad3f4c9934e/estilo.css", "./static/0ad3f4c9934e/pages.css", "./static/0ad3f4c9934e/pages.mjs", "./static/0ad3f4c9934e/acesso.mjs", "./static/0ad3f4c9934e/aparencia.mjs", "./static/0ad3f4c9934e/assinaturas.mjs", "./static/0ad3f4c9934e/backup.mjs", "./static/0ad3f4c9934e/bancos.mjs", "./static/0ad3f4c9934e/central-faturas.mjs", "./static/0ad3f4c9934e/comprovantes.mjs", "./static/0ad3f4c9934e/conciliacao.mjs", "./static/0ad3f4c9934e/conexao.mjs", "./static/0ad3f4c9934e/contas-futuras.mjs", "./static/0ad3f4c9934e/cores-banco.mjs", "./static/0ad3f4c9934e/frase.mjs", "./static/0ad3f4c9934e/gestao.mjs", "./static/0ad3f4c9934e/historico.mjs", "./static/0ad3f4c9934e/previsao.mjs", "./static/0ad3f4c9934e/recursos.mjs", "./static/0ad3f4c9934e/relatorios.mjs", "./static/0ad3f4c9934e/resumo-graficos.mjs", "./static/0ad3f4c9934e/voz.mjs", "./static/0ad3f4c9934e/transcrever.worker.mjs", "./static/0ad3f4c9934e/icone-192.png", "./static/0ad3f4c9934e/icone-512.png", "./index.html", "./manifest.webmanifest"];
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
