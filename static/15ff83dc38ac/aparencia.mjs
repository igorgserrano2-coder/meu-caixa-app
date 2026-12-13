import { armazenamento } from "./recursos.mjs";

const paletas = {
  verde: ["Verde", "#126454"],
  marinho: ["Azul-marinho", "#244d8a"],
  preto: ["Preto", "#30323b"],
  amarelo: ["Amarelo", "#855a08", "#efba35"],
  azul: ["Azul", "#145d92"],
  petroleo: ["Azul-petróleo", "#126371"],
  roxo: ["Roxo", "#644596"],
  vinho: ["Vinho", "#80374d"],
  laranja: ["Laranja", "#a04a20"],
  grafite: ["Grafite", "#4a5769"],
  oliva: ["Oliva", "#596520"],
  rosa: ["Rosa", "#9b3d6d"]
};

export function aplicarTema(selecao) {
  const escuro = selecao === "escuro" || (selecao === "sistema" && matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.dataset.tema = escuro ? "escuro" : "claro";
  document.documentElement.setAttribute("data-bs-theme", escuro ? "dark" : "light");
}

export function aplicarPaleta(preferencia) {
  const chave = Object.hasOwn(paletas, preferencia) ? preferencia : "verde";
  const [, tom, amostra = tom] = paletas[chave];
  const raiz = document.documentElement;
  raiz.dataset.paleta = chave;
  raiz.style.setProperty("--paleta", tom);
  raiz.style.setProperty("--amostra-paleta", amostra);
  raiz.style.setProperty("--botao-paleta", amostra);
  raiz.style.setProperty("--texto-botao-paleta", chave === "amarelo" ? "#332400" : "#ffffff");
}

export function prepararPaletas(menu, grupo) {
  const atual = armazenamento("paleta");
  for (const [chave, [nome, tom, amostra = tom]] of Object.entries(paletas)) {
    const etiqueta = document.createElement("label");
    const campo = document.createElement("input");
    campo.type = "radio";
    campo.name = "paleta";
    campo.value = chave;
    campo.checked = chave === (Object.hasOwn(paletas, atual) ? atual : "verde");
    const cor = document.createElement("span");
    cor.className = "amostra-paleta";
    cor.style.backgroundColor = amostra;
    cor.setAttribute("aria-hidden", "true");
    etiqueta.append(campo, cor, nome);
    grupo.append(etiqueta);
  }
  function aplicar() {
    const chave = grupo.querySelector(":checked").value;
    aplicarPaleta(chave);
    armazenamento("paleta", chave);
  }
  grupo.addEventListener("change", aplicar);
  document.addEventListener("click", (evento) => {
    if (menu.open && !menu.contains(evento.target)) menu.open = false;
  });
  menu.addEventListener("keydown", (evento) => {
    if (evento.key !== "Escape" || !menu.open) return;
    evento.preventDefault();
    menu.open = false;
    menu.querySelector("summary").focus();
  });
}

export function animarTela() {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches || !Element.prototype.animate) return;
  const visiveis = document.querySelectorAll(".content > .page-heading, .content > section:not([hidden])");
  [...visiveis].forEach((item, i) => {
    item.getAnimations().forEach((animacao) => animacao.cancel());
    item.animate([{ opacity: .12, transform: "translateY(20px)" }, { opacity: 1, transform: "translateY(0)" }],
      { duration: 480, delay: i * 52, easing: "cubic-bezier(.22, .82, .24, 1)", fill: "backwards" });
  });
}

const revelar = new IntersectionObserver((entradas, observador) => {
  for (const { target, isIntersecting } of entradas) {
    if (!isIntersecting) continue;
    target.classList.add("grafico-visivel");
    observador.unobserve(target);
  }
}, { threshold: .18 });

export function revelarGrafico(elemento) {
  elemento.classList.remove("grafico-visivel");
  revelar.unobserve(elemento);
  revelar.observe(elemento);
}
