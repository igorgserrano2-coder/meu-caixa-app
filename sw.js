const PREFIXO = "meu-caixa-paginas:";
const CACHE = PREFIXO + "1d971e59c75d";
const ARQUIVOS = ["./static/275488b2edf7/bootstrap.min.css", "./static/275488b2edf7/bootstrap-LICENSE.txt", "./static/275488b2edf7/estilo.css", "./static/275488b2edf7/pages.css", "./static/275488b2edf7/pages.mjs", "./static/275488b2edf7/acesso.mjs", "./static/275488b2edf7/aparencia.mjs", "./static/275488b2edf7/assinaturas.mjs", "./static/275488b2edf7/backup.mjs", "./static/275488b2edf7/bancos.mjs", "./static/275488b2edf7/central-faturas.mjs", "./static/275488b2edf7/comprovantes.mjs", "./static/275488b2edf7/conciliacao.mjs", "./static/275488b2edf7/conexao.mjs", "./static/275488b2edf7/contas-futuras.mjs", "./static/275488b2edf7/cores-banco.mjs", "./static/275488b2edf7/frase.mjs", "./static/275488b2edf7/gestao.mjs", "./static/275488b2edf7/historico.mjs", "./static/275488b2edf7/previsao.mjs", "./static/275488b2edf7/recursos.mjs", "./static/275488b2edf7/relatorios.mjs", "./static/275488b2edf7/resumo-graficos.mjs", "./static/275488b2edf7/voz.mjs", "./static/275488b2edf7/transcrever.worker.mjs", "./static/275488b2edf7/icone-192.png", "./static/275488b2edf7/icone-512.png", "./index.html", "./manifest.webmanifest"];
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
