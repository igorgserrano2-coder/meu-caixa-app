const PREFIXO = "meu-caixa-paginas:";
const CACHE = PREFIXO + "0d1c2767c132";
const ARQUIVOS = ["./static/150afd75eaa0/bootstrap.min.css", "./static/150afd75eaa0/bootstrap-LICENSE.txt", "./static/150afd75eaa0/estilo.css", "./static/150afd75eaa0/pages.css", "./static/150afd75eaa0/pages.mjs", "./static/150afd75eaa0/acesso.mjs", "./static/150afd75eaa0/aparencia.mjs", "./static/150afd75eaa0/assinaturas.mjs", "./static/150afd75eaa0/backup.mjs", "./static/150afd75eaa0/bancos.mjs", "./static/150afd75eaa0/calculadora.mjs", "./static/150afd75eaa0/carteira-investimentos.mjs", "./static/150afd75eaa0/central-faturas.mjs", "./static/150afd75eaa0/comprovantes.mjs", "./static/150afd75eaa0/conciliacao.mjs", "./static/150afd75eaa0/conexao.mjs", "./static/150afd75eaa0/contas-futuras.mjs", "./static/150afd75eaa0/cores-banco.mjs", "./static/150afd75eaa0/frase.mjs", "./static/150afd75eaa0/gestao.mjs", "./static/150afd75eaa0/investimentos.mjs", "./static/150afd75eaa0/historico.mjs", "./static/150afd75eaa0/previsao.mjs", "./static/150afd75eaa0/recursos.mjs", "./static/150afd75eaa0/relatorios.mjs", "./static/150afd75eaa0/resumo-graficos.mjs", "./static/150afd75eaa0/voz.mjs", "./static/150afd75eaa0/transcrever.worker.mjs", "./static/150afd75eaa0/icone-192.png", "./static/150afd75eaa0/icone-512.png", "./index.html", "./manifest.webmanifest"];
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
