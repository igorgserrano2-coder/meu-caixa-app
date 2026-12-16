const PREFIXO = "meu-caixa-paginas:";
const CACHE = PREFIXO + "afa7e201ae1d";
const ARQUIVOS = ["./static/3bdadd68ef62/bootstrap.min.css", "./static/3bdadd68ef62/bootstrap-LICENSE.txt", "./static/3bdadd68ef62/estilo.css", "./static/3bdadd68ef62/pages.css", "./static/3bdadd68ef62/pages.mjs", "./static/3bdadd68ef62/acesso.mjs", "./static/3bdadd68ef62/aparencia.mjs", "./static/3bdadd68ef62/assinaturas.mjs", "./static/3bdadd68ef62/backup.mjs", "./static/3bdadd68ef62/bancos.mjs", "./static/3bdadd68ef62/calculadora.mjs", "./static/3bdadd68ef62/carteira-investimentos.mjs", "./static/3bdadd68ef62/central-faturas.mjs", "./static/3bdadd68ef62/comprovantes.mjs", "./static/3bdadd68ef62/conciliacao.mjs", "./static/3bdadd68ef62/conexao.mjs", "./static/3bdadd68ef62/contas-futuras.mjs", "./static/3bdadd68ef62/cores-banco.mjs", "./static/3bdadd68ef62/frase.mjs", "./static/3bdadd68ef62/frota.mjs", "./static/3bdadd68ef62/gestao.mjs", "./static/3bdadd68ef62/investimentos.mjs", "./static/3bdadd68ef62/historico.mjs", "./static/3bdadd68ef62/previsao.mjs", "./static/3bdadd68ef62/recursos.mjs", "./static/3bdadd68ef62/relatorios.mjs", "./static/3bdadd68ef62/resumo-graficos.mjs", "./static/3bdadd68ef62/voz.mjs", "./static/3bdadd68ef62/transcrever.worker.mjs", "./static/3bdadd68ef62/icone-192.png", "./static/3bdadd68ef62/icone-512.png", "./index.html", "./manifest.webmanifest"];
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
