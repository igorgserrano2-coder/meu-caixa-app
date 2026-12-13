const PREFIXO = "meu-caixa-paginas:";
const CACHE = PREFIXO + "d579c07d36ac";
const ARQUIVOS = ["./static/8e9b2fa2cd69/bootstrap.min.css", "./static/8e9b2fa2cd69/bootstrap-LICENSE.txt", "./static/8e9b2fa2cd69/estilo.css", "./static/8e9b2fa2cd69/pages.css", "./static/8e9b2fa2cd69/pages.mjs", "./static/8e9b2fa2cd69/acesso.mjs", "./static/8e9b2fa2cd69/aparencia.mjs", "./static/8e9b2fa2cd69/assinaturas.mjs", "./static/8e9b2fa2cd69/backup.mjs", "./static/8e9b2fa2cd69/bancos.mjs", "./static/8e9b2fa2cd69/central-faturas.mjs", "./static/8e9b2fa2cd69/comprovantes.mjs", "./static/8e9b2fa2cd69/conciliacao.mjs", "./static/8e9b2fa2cd69/conexao.mjs", "./static/8e9b2fa2cd69/contas-futuras.mjs", "./static/8e9b2fa2cd69/cores-banco.mjs", "./static/8e9b2fa2cd69/frase.mjs", "./static/8e9b2fa2cd69/gestao.mjs", "./static/8e9b2fa2cd69/historico.mjs", "./static/8e9b2fa2cd69/previsao.mjs", "./static/8e9b2fa2cd69/recursos.mjs", "./static/8e9b2fa2cd69/relatorios.mjs", "./static/8e9b2fa2cd69/resumo-graficos.mjs", "./static/8e9b2fa2cd69/voz.mjs", "./static/8e9b2fa2cd69/transcrever.worker.mjs", "./static/8e9b2fa2cd69/icone-192.png", "./static/8e9b2fa2cd69/icone-512.png", "./index.html", "./manifest.webmanifest"];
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
