const PREFIXO = "meu-caixa-paginas:";
const CACHE = PREFIXO + "b5186000d39b";
const ARQUIVOS = ["./static/7445f23b9948/bootstrap.min.css", "./static/7445f23b9948/bootstrap-LICENSE.txt", "./static/7445f23b9948/estilo.css", "./static/7445f23b9948/pages.css", "./static/7445f23b9948/pages.mjs", "./static/7445f23b9948/aparencia.mjs", "./static/7445f23b9948/bancos.mjs", "./static/7445f23b9948/conexao.mjs", "./static/7445f23b9948/cores-banco.mjs", "./static/7445f23b9948/frase.mjs", "./static/7445f23b9948/gestao.mjs", "./static/7445f23b9948/recursos.mjs", "./static/7445f23b9948/relatorios.mjs", "./static/7445f23b9948/voz.mjs", "./static/7445f23b9948/transcrever.worker.mjs", "./static/7445f23b9948/icone-192.png", "./static/7445f23b9948/icone-512.png", "./index.html", "./manifest.webmanifest"];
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
