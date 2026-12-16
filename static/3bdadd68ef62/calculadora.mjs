const operacoes = {
  "+": (a, b) => a + b,
  "-": (a, b) => a - b,
  "*": (a, b) => a * b,
  "/": (a, b) => a / b
};
const simbolos = { "+": "+", "-": "−", "*": "×", "/": "÷" };
const decimal = (valor) => String(valor).replace(".", ",");
const formatar = (valor) => Number.isFinite(valor) ? String(Number(valor.toPrecision(12))) : "Erro";

export function criarCalculadora() {
  let visor = "0";
  let acumulado = null;
  let operador = "";
  let digitando = false;
  let ultimaConta = "";
  let percentual = "";

  const operacaoPendente = () => operador ? decimal(acumulado) + " " + simbolos[operador] : "";

  function calcular() {
    ultimaConta = operacaoPendente() + " " + (percentual || decimal(visor)) + " =";
    percentual = "";
    visor = formatar(operacoes[operador](acumulado, Number(visor)));
    acumulado = null;
    operador = "";
    digitando = false;
  }

  return (tecla) => {
    if (tecla === "C") {
      visor = "0";
      acumulado = null;
      operador = "";
      digitando = false;
      ultimaConta = "";
      percentual = "";
    } else if (/^[0-9.]$/.test(tecla)) {
      ultimaConta = "";
      percentual = "";
      if (!digitando) visor = "0";
      digitando = true;
      if (tecla === ".") {
        if (!visor.includes(".")) visor += tecla;
      } else if (visor.length < 13) {
        visor = visor === "0" ? tecla : visor + tecla;
      }
    } else if (tecla === "Backspace" && digitando) {
      percentual = "";
      visor = visor.slice(0, -1) || "0";
      if (visor === "-") visor = "0";
    } else if (tecla === "%" && visor !== "Erro" && (!operador || digitando)) {
      const base = operador === "+" || operador === "-" ? acumulado : 1;
      percentual = decimal(visor) + "%";
      ultimaConta = "";
      visor = formatar(Number(visor) / 100 * base);
      digitando = Boolean(operador);
    } else if (tecla === "=" && operador && digitando) {
      calcular();
    } else if (Object.hasOwn(operacoes, tecla) && visor !== "Erro") {
      if (operador && digitando) calcular();
      if (visor !== "Erro") {
        acumulado = Number(visor);
        operador = tecla;
        digitando = false;
        percentual = "";
      }
    }
    return {
      valor: decimal(visor),
      operador,
      percentual: Boolean(percentual),
      expressao: [operacaoPendente(), percentual].filter(Boolean).join(" ") || ultimaConta
    };
  };
}

export function montarCalculadora(el) {
  const abrir = el("calculadora-abrir");
  const caixa = el("calculadora");
  const visor = el("calculadora-visor");
  const expressao = el("calculadora-expressao");
  const teclas = caixa.querySelectorAll("[aria-pressed][data-calculadora]");
  const digitar = criarCalculadora();
  function exibir(tecla) {
    const resultado = digitar(tecla);
    visor.value = resultado.valor;
    expressao.textContent = resultado.expressao;
    for (const botao of teclas) {
      const chave = botao.dataset.calculadora;
      botao.setAttribute("aria-pressed", String(chave === resultado.operador || (chave === "%" && resultado.percentual)));
    }
  }

  abrir.addEventListener("click", () => {
    if (caixa.open) caixa.close();
    else {
      caixa.show();
      abrir.setAttribute("aria-expanded", "true");
      caixa.querySelector("[data-calculadora]").focus();
    }
  });
  el("calculadora-fechar").addEventListener("click", () => caixa.close());
  caixa.addEventListener("close", () => {
    abrir.setAttribute("aria-expanded", "false");
    abrir.focus();
  });
  caixa.querySelector(".calculadora-teclas").addEventListener("click", ({ target }) => {
    if (target.dataset.calculadora) exibir(target.dataset.calculadora);
  });
  caixa.addEventListener("keydown", (evento) => {
    if (evento.ctrlKey || evento.metaKey || evento.altKey) return;
    const alternativas = { ",": ".", Enter: "=", Delete: "C", Escape: "fechar" };
    const tecla = alternativas[evento.key] || evento.key;
    if (!/^[0-9.+*/%=-]$/.test(tecla) && !["C", "c", "Backspace", "fechar"].includes(tecla)) return;
    evento.preventDefault();
    if (tecla === "fechar") caixa.close();
    else exibir(tecla === "c" ? "C" : tecla);
  });
}
