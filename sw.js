const PREFIXO = "meu-caixa-paginas:";
const CACHE = PREFIXO + "4310fd79a1ee";
const ARQUIVOS = ["./static/d8abaacec0d5/bootstrap.min.css", "./static/d8abaacec0d5/bootstrap-LICENSE.txt", "./static/d8abaacec0d5/estilo.css", "./static/d8abaacec0d5/pages.css", "./static/d8abaacec0d5/pages.mjs", "./static/d8abaacec0d5/acesso.mjs", "./static/d8abaacec0d5/aparencia.mjs", "./static/d8abaacec0d5/assinaturas.mjs", "./static/d8abaacec0d5/backup.mjs", "./static/d8abaacec0d5/bancos.mjs", "./static/d8abaacec0d5/calculadora.mjs", "./static/d8abaacec0d5/carteira-investimentos.mjs", "./static/d8abaacec0d5/central-faturas.mjs", "./static/d8abaacec0d5/comprovantes.mjs", "./static/d8abaacec0d5/conciliacao.mjs", "./static/d8abaacec0d5/conexao.mjs", "./static/d8abaacec0d5/contas-futuras.mjs", "./static/d8abaacec0d5/cores-banco.mjs", "./static/d8abaacec0d5/frase.mjs", "./static/d8abaacec0d5/gestao.mjs", "./static/d8abaacec0d5/investimentos.mjs", "./static/d8abaacec0d5/historico.mjs", "./static/d8abaacec0d5/previsao.mjs", "./static/d8abaacec0d5/recursos.mjs", "./static/d8abaacec0d5/relatorios.mjs", "./static/d8abaacec0d5/resumo-graficos.mjs", "./static/d8abaacec0d5/voz.mjs", "./static/d8abaacec0d5/transcrever.worker.mjs", "./static/d8abaacec0d5/icone-192.png", "./static/d8abaacec0d5/icone-512.png", "./index.html", "./manifest.webmanifest"];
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
