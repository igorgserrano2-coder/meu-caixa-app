const PREFIXO = "meu-caixa-paginas:";
const CACHE = PREFIXO + "45f0cf8bcb20";
const ARQUIVOS = ["./static/7a7823b3acdd/bootstrap.min.css", "./static/7a7823b3acdd/bootstrap-LICENSE.txt", "./static/7a7823b3acdd/estilo.css", "./static/7a7823b3acdd/pages.css", "./static/7a7823b3acdd/pages.mjs", "./static/7a7823b3acdd/acesso.mjs", "./static/7a7823b3acdd/aparencia.mjs", "./static/7a7823b3acdd/assinaturas.mjs", "./static/7a7823b3acdd/backup.mjs", "./static/7a7823b3acdd/bancos.mjs", "./static/7a7823b3acdd/calculadora.mjs", "./static/7a7823b3acdd/carteira-investimentos.mjs", "./static/7a7823b3acdd/central-faturas.mjs", "./static/7a7823b3acdd/comprovantes.mjs", "./static/7a7823b3acdd/conciliacao.mjs", "./static/7a7823b3acdd/conexao.mjs", "./static/7a7823b3acdd/contas-futuras.mjs", "./static/7a7823b3acdd/cores-banco.mjs", "./static/7a7823b3acdd/frase.mjs", "./static/7a7823b3acdd/gestao.mjs", "./static/7a7823b3acdd/investimentos.mjs", "./static/7a7823b3acdd/historico.mjs", "./static/7a7823b3acdd/previsao.mjs", "./static/7a7823b3acdd/recursos.mjs", "./static/7a7823b3acdd/relatorios.mjs", "./static/7a7823b3acdd/resumo-graficos.mjs", "./static/7a7823b3acdd/voz.mjs", "./static/7a7823b3acdd/transcrever.worker.mjs", "./static/7a7823b3acdd/icone-192.png", "./static/7a7823b3acdd/icone-512.png", "./index.html", "./manifest.webmanifest"];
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
