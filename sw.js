const PREFIXO = "meu-caixa-paginas:";
const CACHE = PREFIXO + "ac8130bcedd3";
const ARQUIVOS = ["./static/811168878f82/bootstrap.min.css", "./static/811168878f82/bootstrap-LICENSE.txt", "./static/811168878f82/estilo.css", "./static/811168878f82/pages.css", "./static/811168878f82/pages.mjs", "./static/811168878f82/acesso.mjs", "./static/811168878f82/aparencia.mjs", "./static/811168878f82/assinaturas.mjs", "./static/811168878f82/backup.mjs", "./static/811168878f82/bancos.mjs", "./static/811168878f82/central-faturas.mjs", "./static/811168878f82/comprovantes.mjs", "./static/811168878f82/conciliacao.mjs", "./static/811168878f82/conexao.mjs", "./static/811168878f82/contas-futuras.mjs", "./static/811168878f82/cores-banco.mjs", "./static/811168878f82/frase.mjs", "./static/811168878f82/gestao.mjs", "./static/811168878f82/historico.mjs", "./static/811168878f82/previsao.mjs", "./static/811168878f82/recursos.mjs", "./static/811168878f82/relatorios.mjs", "./static/811168878f82/resumo-graficos.mjs", "./static/811168878f82/voz.mjs", "./static/811168878f82/transcrever.worker.mjs", "./static/811168878f82/icone-192.png", "./static/811168878f82/icone-512.png", "./index.html", "./manifest.webmanifest"];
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
