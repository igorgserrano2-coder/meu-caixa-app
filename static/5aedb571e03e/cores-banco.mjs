import { normalizar } from "./frase.mjs";

const padrao = { nome: "#164640", fundo: "#f1f8f6", fundoEscuro: "#17332f" };
const paletas = [
  [/\bmercado\s*pago\b/, { nome: "#07549b", fundo: "#dceeff", fundoEscuro: "#142c46", barra: "#3288e6" }],
  [/\bneon\b/, { nome: "#075c74", fundo: "#e2f9ff", fundoEscuro: "#102f3c", barra: "#56cae0" }],
  [/\bnu\s*bank\b/, { nome: "#7521aa", fundo: "#f2e5ff", fundoEscuro: "#2e1d45", barra: "#a469dc" }],
  [/\bsantander\b/, { nome: "#ad1634", fundo: "#ffeaed", fundoEscuro: "#42202a", barra: "#ee5964" }],
  [/\bnext\b/, { nome: "#17643c", fundo: "#e3f8e6", fundoEscuro: "#15372a", barra: "#42ae6d" }],
  [/^(?:banco\s+)?inter(?:\s+(?:bank|banco|digital))?$/, { nome: "#a0410a", fundo: "#fff0de", fundoEscuro: "#3c291a", barra: "#e77832" }],
  [/\bitau\b/, { nome: "#9d3c09", fundo: "#fff1e5", fundoEscuro: "#3d251a", barra: "#ff9547" }]
];

const corValida = (cor) => typeof cor === "string" && /^#[0-9a-f]{6}$/i.test(cor);

export function coresDoBanco(nome, definidas = null) {
  const marca = paletas.find(([busca]) => busca.test(normalizar(nome.trim())))?.[1];
  const cores = marca || padrao;
  const nomePersonalizado = corValida(definidas?.nome) ? definidas.nome : null;
  const fundo = corValida(definidas?.fundo) ? definidas.fundo : null;
  return {
    nome: nomePersonalizado || cores.nome,
    nomePersonalizado,
    fundo: fundo || cores.fundo,
    fundoEscuro: fundo || cores.fundoEscuro,
    barra: fundo || cores.barra || nomePersonalizado,
    temCor: Boolean(marca || nomePersonalizado || fundo)
  };
}

const canais = (cor) => [1, 3, 5].map((i) => parseInt(cor.slice(i, i + 2), 16));
function luminancia(cor) {
  const [r, g, b] = canais(cor).map((valor) => {
    const canal = valor / 255;
    return canal <= .04045 ? canal / 12.92 : ((canal + .055) / 1.055) ** 2.4;
  });
  return .2126 * r + .7152 * g + .0722 * b;
}

function misturar(cor, destino, fracao) {
  return "#" + canais(cor).map((canal, i) =>
    Math.round(canal + (destino[i] - canal) * fracao).toString(16).padStart(2, "0")).join("");
}

function contraste(texto, fundo) {
  const a = luminancia(texto);
  const b = luminancia(fundo);
  return (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
}

function corDeTexto(fundo) {
  return contraste("#000000", fundo) >= contraste("#ffffff", fundo) ? "#000000" : "#ffffff";
}

export function corLegivel(nome, fundo) {
  const destino = canais(corDeTexto(fundo));
  for (let i = 0; i <= 20; i++) {
    const cor = misturar(nome, destino, i / 20);
    if (contraste(cor, fundo) >= 4.5) return cor;
  }
  return misturar(nome, destino, 1);
}

export function colorirBanco(elemento, banco, definidas, previa = false) {
  const cores = coresDoBanco(banco, definidas);
  elemento.classList.toggle("banco-colorido", cores.temCor || previa);
  for (const [tema, fundo] of [["claro", cores.fundo], ["escuro", cores.fundoEscuro]]) {
    elemento.style.setProperty("--banco-fundo-" + tema, fundo);
    const corTexto = corDeTexto(fundo);
    const tomMetrica = misturar(fundo, canais(corTexto), .05);
    elemento.style.setProperty("--banco-nome-" + tema, corLegivel(cores.nome, fundo));
    elemento.style.setProperty("--banco-texto-" + tema, corTexto);
    elemento.style.setProperty("--banco-metrica-" + tema, contraste(corTexto, tomMetrica) >= 4.5 ? tomMetrica : fundo);
  }
}
