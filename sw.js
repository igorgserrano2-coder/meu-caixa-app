const PREFIXO = "meu-caixa-paginas:";
const CACHE = PREFIXO + "23298000566a";
const ARQUIVOS = ["./static/8563221eaa14/bootstrap.min.css", "./static/8563221eaa14/bootstrap-LICENSE.txt", "./static/8563221eaa14/estilo.css", "./static/8563221eaa14/pages.css", "./static/8563221eaa14/pages.mjs", "./static/8563221eaa14/acesso.mjs", "./static/8563221eaa14/aparencia.mjs", "./static/8563221eaa14/assinaturas.mjs", "./static/8563221eaa14/backup.mjs", "./static/8563221eaa14/bancos.mjs", "./static/8563221eaa14/carteira-investimentos.mjs", "./static/8563221eaa14/central-faturas.mjs", "./static/8563221eaa14/comprovantes.mjs", "./static/8563221eaa14/conciliacao.mjs", "./static/8563221eaa14/conexao.mjs", "./static/8563221eaa14/contas-futuras.mjs", "./static/8563221eaa14/cores-banco.mjs", "./static/8563221eaa14/frase.mjs", "./static/8563221eaa14/gestao.mjs", "./static/8563221eaa14/investimentos.mjs", "./static/8563221eaa14/historico.mjs", "./static/8563221eaa14/previsao.mjs", "./static/8563221eaa14/recursos.mjs", "./static/8563221eaa14/relatorios.mjs", "./static/8563221eaa14/resumo-graficos.mjs", "./static/8563221eaa14/voz.mjs", "./static/8563221eaa14/transcrever.worker.mjs", "./static/8563221eaa14/icone-192.png", "./static/8563221eaa14/icone-512.png", "./index.html", "./manifest.webmanifest"];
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
