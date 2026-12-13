const PREFIXO = "meu-caixa-paginas:";
const CACHE = PREFIXO + "1cb2250a4dd4";
const ARQUIVOS = ["./static/2f2e0eaea393/bootstrap.min.css", "./static/2f2e0eaea393/bootstrap-LICENSE.txt", "./static/2f2e0eaea393/estilo.css", "./static/2f2e0eaea393/pages.css", "./static/2f2e0eaea393/pages.mjs", "./static/2f2e0eaea393/acesso.mjs", "./static/2f2e0eaea393/aparencia.mjs", "./static/2f2e0eaea393/assinaturas.mjs", "./static/2f2e0eaea393/backup.mjs", "./static/2f2e0eaea393/bancos.mjs", "./static/2f2e0eaea393/central-faturas.mjs", "./static/2f2e0eaea393/comprovantes.mjs", "./static/2f2e0eaea393/conciliacao.mjs", "./static/2f2e0eaea393/conexao.mjs", "./static/2f2e0eaea393/contas-futuras.mjs", "./static/2f2e0eaea393/cores-banco.mjs", "./static/2f2e0eaea393/frase.mjs", "./static/2f2e0eaea393/gestao.mjs", "./static/2f2e0eaea393/historico.mjs", "./static/2f2e0eaea393/previsao.mjs", "./static/2f2e0eaea393/recursos.mjs", "./static/2f2e0eaea393/relatorios.mjs", "./static/2f2e0eaea393/resumo-graficos.mjs", "./static/2f2e0eaea393/voz.mjs", "./static/2f2e0eaea393/transcrever.worker.mjs", "./static/2f2e0eaea393/icone-192.png", "./static/2f2e0eaea393/icone-512.png", "./index.html", "./manifest.webmanifest"];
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
