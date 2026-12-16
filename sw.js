const PREFIXO = "meu-caixa-paginas:";
const CACHE = PREFIXO + "abe895143139";
const ARQUIVOS = ["./static/9463beb284e9/bootstrap.min.css", "./static/9463beb284e9/bootstrap-LICENSE.txt", "./static/9463beb284e9/estilo.css", "./static/9463beb284e9/pages.css", "./static/9463beb284e9/pages.mjs", "./static/9463beb284e9/acesso.mjs", "./static/9463beb284e9/aparencia.mjs", "./static/9463beb284e9/assinaturas.mjs", "./static/9463beb284e9/backup.mjs", "./static/9463beb284e9/bancos.mjs", "./static/9463beb284e9/calculadora.mjs", "./static/9463beb284e9/carteira-investimentos.mjs", "./static/9463beb284e9/central-faturas.mjs", "./static/9463beb284e9/comprovantes.mjs", "./static/9463beb284e9/conciliacao.mjs", "./static/9463beb284e9/conexao.mjs", "./static/9463beb284e9/contas-futuras.mjs", "./static/9463beb284e9/cores-banco.mjs", "./static/9463beb284e9/frase.mjs", "./static/9463beb284e9/gestao.mjs", "./static/9463beb284e9/investimentos.mjs", "./static/9463beb284e9/historico.mjs", "./static/9463beb284e9/previsao.mjs", "./static/9463beb284e9/recursos.mjs", "./static/9463beb284e9/relatorios.mjs", "./static/9463beb284e9/resumo-graficos.mjs", "./static/9463beb284e9/voz.mjs", "./static/9463beb284e9/transcrever.worker.mjs", "./static/9463beb284e9/icone-192.png", "./static/9463beb284e9/icone-512.png", "./index.html", "./manifest.webmanifest"];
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
