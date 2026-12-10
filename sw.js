const PREFIXO = "meu-caixa-paginas:";
const CACHE = PREFIXO + "341248b0c200";
const ARQUIVOS = ["./static/db29efe131cd/bootstrap.min.css", "./static/db29efe131cd/bootstrap-LICENSE.txt", "./static/db29efe131cd/estilo.css", "./static/db29efe131cd/pages.css", "./static/db29efe131cd/pages.mjs", "./static/db29efe131cd/acesso.mjs", "./static/db29efe131cd/aparencia.mjs", "./static/db29efe131cd/assinaturas.mjs", "./static/db29efe131cd/backup.mjs", "./static/db29efe131cd/bancos.mjs", "./static/db29efe131cd/central-faturas.mjs", "./static/db29efe131cd/comprovantes.mjs", "./static/db29efe131cd/conciliacao.mjs", "./static/db29efe131cd/conexao.mjs", "./static/db29efe131cd/contas-futuras.mjs", "./static/db29efe131cd/cores-banco.mjs", "./static/db29efe131cd/frase.mjs", "./static/db29efe131cd/gestao.mjs", "./static/db29efe131cd/historico.mjs", "./static/db29efe131cd/previsao.mjs", "./static/db29efe131cd/recursos.mjs", "./static/db29efe131cd/relatorios.mjs", "./static/db29efe131cd/resumo-graficos.mjs", "./static/db29efe131cd/voz.mjs", "./static/db29efe131cd/transcrever.worker.mjs", "./static/db29efe131cd/icone-192.png", "./static/db29efe131cd/icone-512.png", "./index.html", "./manifest.webmanifest"];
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
