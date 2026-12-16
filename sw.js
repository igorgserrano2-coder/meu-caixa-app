const PREFIXO = "meu-caixa-paginas:";
const CACHE = PREFIXO + "b895a4191958";
const ARQUIVOS = ["./static/361cff25ec8b/bootstrap.min.css", "./static/361cff25ec8b/bootstrap-LICENSE.txt", "./static/361cff25ec8b/estilo.css", "./static/361cff25ec8b/pages.css", "./static/361cff25ec8b/pages.mjs", "./static/361cff25ec8b/acesso.mjs", "./static/361cff25ec8b/aparencia.mjs", "./static/361cff25ec8b/assinaturas.mjs", "./static/361cff25ec8b/backup.mjs", "./static/361cff25ec8b/bancos.mjs", "./static/361cff25ec8b/calculadora.mjs", "./static/361cff25ec8b/carteira-investimentos.mjs", "./static/361cff25ec8b/central-faturas.mjs", "./static/361cff25ec8b/comprovantes.mjs", "./static/361cff25ec8b/conciliacao.mjs", "./static/361cff25ec8b/conexao.mjs", "./static/361cff25ec8b/contas-futuras.mjs", "./static/361cff25ec8b/cores-banco.mjs", "./static/361cff25ec8b/frase.mjs", "./static/361cff25ec8b/frota.mjs", "./static/361cff25ec8b/gestao.mjs", "./static/361cff25ec8b/investimentos.mjs", "./static/361cff25ec8b/historico.mjs", "./static/361cff25ec8b/previsao.mjs", "./static/361cff25ec8b/recursos.mjs", "./static/361cff25ec8b/relatorios.mjs", "./static/361cff25ec8b/resumo-graficos.mjs", "./static/361cff25ec8b/voz.mjs", "./static/361cff25ec8b/transcrever.worker.mjs", "./static/361cff25ec8b/icone-192.png", "./static/361cff25ec8b/icone-512.png", "./index.html", "./manifest.webmanifest"];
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
