const PREFIXO = "meu-caixa-paginas:";
const CACHE = PREFIXO + "8088e91f3593";
const ARQUIVOS = ["./static/d6e376b5d21c/bootstrap.min.css", "./static/d6e376b5d21c/bootstrap-LICENSE.txt", "./static/d6e376b5d21c/estilo.css", "./static/d6e376b5d21c/pages.css", "./static/d6e376b5d21c/pages.mjs", "./static/d6e376b5d21c/acesso.mjs", "./static/d6e376b5d21c/aparencia.mjs", "./static/d6e376b5d21c/assinaturas.mjs", "./static/d6e376b5d21c/backup.mjs", "./static/d6e376b5d21c/bancos.mjs", "./static/d6e376b5d21c/central-faturas.mjs", "./static/d6e376b5d21c/comprovantes.mjs", "./static/d6e376b5d21c/conciliacao.mjs", "./static/d6e376b5d21c/conexao.mjs", "./static/d6e376b5d21c/contas-futuras.mjs", "./static/d6e376b5d21c/cores-banco.mjs", "./static/d6e376b5d21c/frase.mjs", "./static/d6e376b5d21c/gestao.mjs", "./static/d6e376b5d21c/historico.mjs", "./static/d6e376b5d21c/previsao.mjs", "./static/d6e376b5d21c/recursos.mjs", "./static/d6e376b5d21c/relatorios.mjs", "./static/d6e376b5d21c/resumo-graficos.mjs", "./static/d6e376b5d21c/voz.mjs", "./static/d6e376b5d21c/transcrever.worker.mjs", "./static/d6e376b5d21c/icone-192.png", "./static/d6e376b5d21c/icone-512.png", "./index.html", "./manifest.webmanifest"];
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
