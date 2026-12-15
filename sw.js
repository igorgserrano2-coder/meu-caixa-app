const PREFIXO = "meu-caixa-paginas:";
const CACHE = PREFIXO + "e3ba114ff1a8";
const ARQUIVOS = ["./static/fa205fb9dbf9/bootstrap.min.css", "./static/fa205fb9dbf9/bootstrap-LICENSE.txt", "./static/fa205fb9dbf9/estilo.css", "./static/fa205fb9dbf9/pages.css", "./static/fa205fb9dbf9/pages.mjs", "./static/fa205fb9dbf9/acesso.mjs", "./static/fa205fb9dbf9/aparencia.mjs", "./static/fa205fb9dbf9/assinaturas.mjs", "./static/fa205fb9dbf9/backup.mjs", "./static/fa205fb9dbf9/bancos.mjs", "./static/fa205fb9dbf9/carteira-investimentos.mjs", "./static/fa205fb9dbf9/central-faturas.mjs", "./static/fa205fb9dbf9/comprovantes.mjs", "./static/fa205fb9dbf9/conciliacao.mjs", "./static/fa205fb9dbf9/conexao.mjs", "./static/fa205fb9dbf9/contas-futuras.mjs", "./static/fa205fb9dbf9/cores-banco.mjs", "./static/fa205fb9dbf9/frase.mjs", "./static/fa205fb9dbf9/gestao.mjs", "./static/fa205fb9dbf9/investimentos.mjs", "./static/fa205fb9dbf9/historico.mjs", "./static/fa205fb9dbf9/previsao.mjs", "./static/fa205fb9dbf9/recursos.mjs", "./static/fa205fb9dbf9/relatorios.mjs", "./static/fa205fb9dbf9/resumo-graficos.mjs", "./static/fa205fb9dbf9/voz.mjs", "./static/fa205fb9dbf9/transcrever.worker.mjs", "./static/fa205fb9dbf9/icone-192.png", "./static/fa205fb9dbf9/icone-512.png", "./index.html", "./manifest.webmanifest"];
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
