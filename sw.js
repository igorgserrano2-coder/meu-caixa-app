const PREFIXO = "meu-caixa-paginas:";
const CACHE = PREFIXO + "bef788f0d165";
const ARQUIVOS = ["./static/13891c806dc6/bootstrap.min.css", "./static/13891c806dc6/bootstrap-LICENSE.txt", "./static/13891c806dc6/estilo.css", "./static/13891c806dc6/pages.css", "./static/13891c806dc6/pages.mjs", "./static/13891c806dc6/acesso.mjs", "./static/13891c806dc6/aparencia.mjs", "./static/13891c806dc6/assinaturas.mjs", "./static/13891c806dc6/backup.mjs", "./static/13891c806dc6/bancos.mjs", "./static/13891c806dc6/calculadora.mjs", "./static/13891c806dc6/carteira-investimentos.mjs", "./static/13891c806dc6/central-faturas.mjs", "./static/13891c806dc6/comprovantes.mjs", "./static/13891c806dc6/conciliacao.mjs", "./static/13891c806dc6/conexao.mjs", "./static/13891c806dc6/contas-futuras.mjs", "./static/13891c806dc6/cores-banco.mjs", "./static/13891c806dc6/frase.mjs", "./static/13891c806dc6/gestao.mjs", "./static/13891c806dc6/investimentos.mjs", "./static/13891c806dc6/historico.mjs", "./static/13891c806dc6/previsao.mjs", "./static/13891c806dc6/recursos.mjs", "./static/13891c806dc6/relatorios.mjs", "./static/13891c806dc6/resumo-graficos.mjs", "./static/13891c806dc6/voz.mjs", "./static/13891c806dc6/transcrever.worker.mjs", "./static/13891c806dc6/icone-192.png", "./static/13891c806dc6/icone-512.png", "./index.html", "./manifest.webmanifest"];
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
