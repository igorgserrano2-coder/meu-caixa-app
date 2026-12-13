const PREFIXO = "meu-caixa-paginas:";
const CACHE = PREFIXO + "a58640f1a159";
const ARQUIVOS = ["./static/9dce91c95857/bootstrap.min.css", "./static/9dce91c95857/bootstrap-LICENSE.txt", "./static/9dce91c95857/estilo.css", "./static/9dce91c95857/pages.css", "./static/9dce91c95857/pages.mjs", "./static/9dce91c95857/acesso.mjs", "./static/9dce91c95857/aparencia.mjs", "./static/9dce91c95857/assinaturas.mjs", "./static/9dce91c95857/backup.mjs", "./static/9dce91c95857/bancos.mjs", "./static/9dce91c95857/central-faturas.mjs", "./static/9dce91c95857/comprovantes.mjs", "./static/9dce91c95857/conciliacao.mjs", "./static/9dce91c95857/conexao.mjs", "./static/9dce91c95857/contas-futuras.mjs", "./static/9dce91c95857/cores-banco.mjs", "./static/9dce91c95857/frase.mjs", "./static/9dce91c95857/gestao.mjs", "./static/9dce91c95857/historico.mjs", "./static/9dce91c95857/previsao.mjs", "./static/9dce91c95857/recursos.mjs", "./static/9dce91c95857/relatorios.mjs", "./static/9dce91c95857/resumo-graficos.mjs", "./static/9dce91c95857/voz.mjs", "./static/9dce91c95857/transcrever.worker.mjs", "./static/9dce91c95857/icone-192.png", "./static/9dce91c95857/icone-512.png", "./index.html", "./manifest.webmanifest"];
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
