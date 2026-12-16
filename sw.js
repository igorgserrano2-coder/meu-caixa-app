const PREFIXO = "meu-caixa-paginas:";
const CACHE = PREFIXO + "7eeb64d0387b";
const ARQUIVOS = ["./static/5aedb571e03e/bootstrap.min.css", "./static/5aedb571e03e/bootstrap-LICENSE.txt", "./static/5aedb571e03e/estilo.css", "./static/5aedb571e03e/pages.css", "./static/5aedb571e03e/pages.mjs", "./static/5aedb571e03e/acesso.mjs", "./static/5aedb571e03e/aparencia.mjs", "./static/5aedb571e03e/assinaturas.mjs", "./static/5aedb571e03e/backup.mjs", "./static/5aedb571e03e/bancos.mjs", "./static/5aedb571e03e/calculadora.mjs", "./static/5aedb571e03e/carteira-investimentos.mjs", "./static/5aedb571e03e/central-faturas.mjs", "./static/5aedb571e03e/comprovantes.mjs", "./static/5aedb571e03e/conciliacao.mjs", "./static/5aedb571e03e/conexao.mjs", "./static/5aedb571e03e/contas-futuras.mjs", "./static/5aedb571e03e/cores-banco.mjs", "./static/5aedb571e03e/frase.mjs", "./static/5aedb571e03e/frota.mjs", "./static/5aedb571e03e/gestao.mjs", "./static/5aedb571e03e/investimentos.mjs", "./static/5aedb571e03e/historico.mjs", "./static/5aedb571e03e/previsao.mjs", "./static/5aedb571e03e/recursos.mjs", "./static/5aedb571e03e/relatorios.mjs", "./static/5aedb571e03e/resumo-graficos.mjs", "./static/5aedb571e03e/voz.mjs", "./static/5aedb571e03e/transcrever.worker.mjs", "./static/5aedb571e03e/icone-192.png", "./static/5aedb571e03e/icone-512.png", "./index.html", "./manifest.webmanifest"];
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
