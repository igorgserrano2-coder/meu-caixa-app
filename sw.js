const PREFIXO = "meu-caixa-paginas:";
const CACHE = PREFIXO + "7a632c92970a";
const ARQUIVOS = ["./static/c57b8255ee72/bootstrap.min.css", "./static/c57b8255ee72/bootstrap-LICENSE.txt", "./static/c57b8255ee72/estilo.css", "./static/c57b8255ee72/pages.css", "./static/c57b8255ee72/pages.mjs", "./static/c57b8255ee72/acesso.mjs", "./static/c57b8255ee72/aparencia.mjs", "./static/c57b8255ee72/assinaturas.mjs", "./static/c57b8255ee72/backup.mjs", "./static/c57b8255ee72/bancos.mjs", "./static/c57b8255ee72/central-faturas.mjs", "./static/c57b8255ee72/comprovantes.mjs", "./static/c57b8255ee72/conciliacao.mjs", "./static/c57b8255ee72/conexao.mjs", "./static/c57b8255ee72/contas-futuras.mjs", "./static/c57b8255ee72/cores-banco.mjs", "./static/c57b8255ee72/frase.mjs", "./static/c57b8255ee72/gestao.mjs", "./static/c57b8255ee72/historico.mjs", "./static/c57b8255ee72/previsao.mjs", "./static/c57b8255ee72/recursos.mjs", "./static/c57b8255ee72/relatorios.mjs", "./static/c57b8255ee72/resumo-graficos.mjs", "./static/c57b8255ee72/voz.mjs", "./static/c57b8255ee72/transcrever.worker.mjs", "./static/c57b8255ee72/icone-192.png", "./static/c57b8255ee72/icone-512.png", "./index.html", "./manifest.webmanifest"];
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
