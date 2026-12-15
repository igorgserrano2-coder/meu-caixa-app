const PREFIXO = "meu-caixa-paginas:";
const CACHE = PREFIXO + "faa65b2f86c0";
const ARQUIVOS = ["./static/4c4a39c6b14e/bootstrap.min.css", "./static/4c4a39c6b14e/bootstrap-LICENSE.txt", "./static/4c4a39c6b14e/estilo.css", "./static/4c4a39c6b14e/pages.css", "./static/4c4a39c6b14e/pages.mjs", "./static/4c4a39c6b14e/acesso.mjs", "./static/4c4a39c6b14e/aparencia.mjs", "./static/4c4a39c6b14e/assinaturas.mjs", "./static/4c4a39c6b14e/backup.mjs", "./static/4c4a39c6b14e/bancos.mjs", "./static/4c4a39c6b14e/calculadora.mjs", "./static/4c4a39c6b14e/carteira-investimentos.mjs", "./static/4c4a39c6b14e/central-faturas.mjs", "./static/4c4a39c6b14e/comprovantes.mjs", "./static/4c4a39c6b14e/conciliacao.mjs", "./static/4c4a39c6b14e/conexao.mjs", "./static/4c4a39c6b14e/contas-futuras.mjs", "./static/4c4a39c6b14e/cores-banco.mjs", "./static/4c4a39c6b14e/frase.mjs", "./static/4c4a39c6b14e/gestao.mjs", "./static/4c4a39c6b14e/investimentos.mjs", "./static/4c4a39c6b14e/historico.mjs", "./static/4c4a39c6b14e/previsao.mjs", "./static/4c4a39c6b14e/recursos.mjs", "./static/4c4a39c6b14e/relatorios.mjs", "./static/4c4a39c6b14e/resumo-graficos.mjs", "./static/4c4a39c6b14e/voz.mjs", "./static/4c4a39c6b14e/transcrever.worker.mjs", "./static/4c4a39c6b14e/icone-192.png", "./static/4c4a39c6b14e/icone-512.png", "./index.html", "./manifest.webmanifest"];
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
