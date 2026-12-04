import { lerValor, normalizar } from "./frase.mjs";
import { dataCurta, dataNoMes, faturaDe, mesNome, moeda, periodos } from "./recursos.mjs";

export const chaveBanco = (nome) => normalizar(nome || "").trim().replace(/\s+/g, " ");

export function contasDisponiveis(config) {
  const contas = new Map(config.cartoes.map((item) => [chaveBanco(item.banco), { ...item, credito: true }]));
  for (const item of config.bancos || []) contas.set(chaveBanco(item.banco), item);
  return [...contas.values()].sort((a, b) => a.banco.localeCompare(b.banco, "pt-BR"));
}

const fluxo = (item) => item.tipo === "entrada" ? item.centavos : -item.centavos;
const pertence = (item, conta) => item.revisado && chaveBanco(item.banco) === chaveBanco(conta.banco);
const movimentoConta = (item) => item.quitacao || item.meio !== "credito";
const janelaDaConta = (conta, linhas, fim) => linhas.filter((item) =>
  pertence(item, conta) && item.dia >= conta.dataSaldo && item.dia <= fim);

export function saldoConta(conta, linhas, fim) {
  if (!conta.dataSaldo || conta.dataSaldo > fim) return null;
  return conta.saldoInicial + janelaDaConta(conta, linhas, fim)
    .filter(movimentoConta).reduce((saldo, item) => saldo + fluxo(item), 0);
}

// O fluxo do período já inclui lançamentos confirmados de todas as contas.
// Só acrescentamos a posição anterior e a referência inicial de cada conta.
export function baseDoPeriodo(contas, linhas, inicio, fim, banco = "") {
  return contas.reduce((base, conta) => {
    if (!conta.dataSaldo || conta.dataSaldo > fim || (banco && chaveBanco(banco) !== chaveBanco(conta.banco))) return base;
    const anterior = janelaDaConta(conta, linhas, fim).filter((item) => !item.quitacao && item.dia < inicio)
      .reduce((saldo, item) => saldo + fluxo(item), 0);
    // Se a referência é no meio do período, ela já inclui os movimentos anteriores a ela.
    const jaNoSaldo = linhas.filter((item) => pertence(item, conta) && !item.quitacao &&
      item.dia >= inicio && item.dia < conta.dataSaldo).reduce((saldo, item) => saldo + fluxo(item), 0);
    return base + conta.saldoInicial + anterior - jaNoSaldo;
  }, 0);
}

export function posicaoCartao(conta, linhas, dataAtual) {
  const itens = linhas.filter((item) => pertence(item, conta) && (item.meio === "credito" || item.quitacao));
  const inicioGrupo = new Map();
  for (const item of itens) {
    if (item.grupo && (!inicioGrupo.has(item.grupo) || item.dia < inicioGrupo.get(item.grupo))) {
      inicioGrupo.set(item.grupo, item.dia);
    }
  }
  const faturas = new Map();
  const referencia = conta.usadoInicial != null && conta.dataCredito && conta.dataCredito <= dataAtual ? conta.dataCredito : "";
  if (referencia && conta.usadoInicial > 0) {
    const { mes } = periodos(referencia.slice(0, 7), Number(referencia.slice(-2)) > conta.vencimento ? 1 : 0);
    faturas.set("abertura", { chave: "abertura", competencia: mes, vencimento: dataNoMes(mes, conta.vencimento),
      total: conta.usadoInicial, pago: 0 });
  }
  const eventos = itens
    .map((item) => ({ item, data: inicioGrupo.get(item.grupo) || item.dia }))
    .filter(({ data }) => data <= dataAtual && (!referencia || data >= referencia))
    .sort((a, b) => a.data.localeCompare(b.data) || Number(Boolean(a.item.quitacao)) - Number(Boolean(b.item.quitacao)));
  for (const { item } of eventos) {
    if (item.quitacao) {
      let pagamento = item.centavos;
      const competencia = faturaDe(item.dia, conta).competencia;
      const destinos = item.faturaAlvo ? [faturas.get(item.faturaAlvo)].filter(Boolean) :
        [...faturas.values()].filter((fatura) => fatura.chave === "abertura" || fatura.competencia <= competencia)
          .sort((a, b) => a.vencimento.localeCompare(b.vencimento));
      for (const fatura of destinos) {
        if (!pagamento) break;
        const aplicado = Math.min(pagamento, Math.max(0, fatura.total - fatura.pago));
        fatura.pago += aplicado;
        pagamento -= aplicado;
      }
    } else {
      const prazo = faturaDe(item.dia, conta);
      const fatura = faturas.get(prazo.competencia) || { ...prazo, chave: prazo.competencia, total: 0, pago: 0 };
      fatura.total -= fluxo(item);
      faturas.set(prazo.competencia, fatura);
    }
  }
  const lista = [...faturas.values()].sort((a, b) => a.vencimento.localeCompare(b.vencimento))
    .map((item) => ({ ...item, aberto: Math.max(0, item.total - item.pago) }));
  return { faturas: lista, usado: lista.reduce((soma, item) => soma + item.aberto, 0) };
}

export function montarBancos({ el, criar, estado, formulario, atualizaConfig, editar, hoje }) {
  let nomeEmEdicao = "";
  const campos = ["limite", "fechamento", "vencimento"];
  const campo = (nome) => el("conta-" + nome);
  const valor = (centavos) => centavos == null ? "" : (centavos / 100).toFixed(2).replace(".", ",");

  function mostrarCartao() {
    const ativo = campo("credito").checked;
    campo("cartao").hidden = !ativo;
    for (const nome of campos) campo(nome).required = ativo;
    previaCartao();
  }

  function lerCartao() {
    const jaUsado = campo("usado").value.trim();
    return {
      banco: campo("nome").value.trim(),
      limite: lerValor(campo("limite").value),
      fechamento: campo("fechamento").valueAsNumber,
      vencimento: campo("vencimento").valueAsNumber,
      usadoInicial: jaUsado ? lerValor(jaUsado) : null,
      dataCredito: jaUsado ? campo("credito-data").value : ""
    };
  }

  function previaCartao() {
    if (!campo("credito").checked) return;
    const conta = lerCartao();
    campo("credito-data").required = Boolean(campo("usado").value.trim());
    const calendario = [conta.fechamento, conta.vencimento].every((dia) => Number.isInteger(dia) && dia >= 1 && dia <= 31);
    const usado = calendario && conta.banco ? posicaoCartao(conta, estado().lancamentos, hoje()).usado : conta.usadoInicial;
    campo("previa-usado").textContent = usado == null ? "—" : moeda(usado);
    campo("previa-disponivel").textContent = usado == null || conta.limite == null ? "—" : moeda(conta.limite - usado);
  }

  function formularioBanco(conta = {}) {
    el("banco-form").reset();
    nomeEmEdicao = conta.banco || "";
    campo("nome").value = nomeEmEdicao;
    campo("nome").readOnly = Boolean(nomeEmEdicao);
    el("banco-titulo").textContent = nomeEmEdicao ? "Editar " + nomeEmEdicao : "Cadastrar banco";
    campo("cancelar").hidden = !nomeEmEdicao;
    campo("saldo").value = valor(conta.saldoInicial);
    campo("data").value = conta.dataSaldo || hoje();
    campo("credito").checked = Boolean(conta.credito);
    campo("limite").value = valor(conta.limite);
    campo("usado").value = valor(conta.usadoInicial);
    campo("credito-data").value = conta.dataCredito || hoje();
    campo("fechamento").value = conta.fechamento || "";
    campo("vencimento").value = conta.vencimento || "";
    campo("erro").hidden = true;
    mostrarCartao();
  }

  campo("cancelar").addEventListener("click", () => formularioBanco());
  campo("credito").addEventListener("change", mostrarCartao);
  for (const nome of ["nome", ...campos, "usado", "credito-data"]) campo(nome).addEventListener("input", previaCartao);
  formulario("banco-form", async () => {
    campo("erro").hidden = true;
    try {
      const banco = campo("nome").value.trim().replace(/\s+/g, " ");
      const dataSaldo = campo("data").value;
      const texto = campo("saldo").value.trim().replace(/^−/, "-");
      const saldo = lerValor(texto.replace(/^[-+]\s*/, ""));
      if (!banco || !dataSaldo || saldo === null) throw new Error("Confira o nome, a data e o saldo inicial.");
      const credito = campo("credito").checked;
      const dadosCartao = lerCartao();
      const limite = credito ? dadosCartao.limite : null;
      if (credito && limite === null) throw new Error("Informe o limite do cartão em reais.");
      const conta = { banco, dataSaldo, saldoInicial: texto.startsWith("-") ? -saldo : saldo, credito, limite };
      if (credito) {
        if (campo("usado").value.trim() && dadosCartao.usadoInicial === null) {
          throw new Error("Confira o valor já usado no cartão.");
        }
        Object.assign(conta, { ...dadosCartao, banco });
      }
      await atualizaConfig("bancos", (itens) => {
        if (!nomeEmEdicao && itens.some((item) => chaveBanco(item.banco) === chaveBanco(banco))) {
          throw new Error("Este banco já está cadastrado. Abra Editar na conta.");
        }
        return [...itens.filter((item) => chaveBanco(item.banco) !== chaveBanco(banco)), conta];
      });
      formularioBanco();
    } catch (erro) {
      campo("erro").textContent = erro.message;
      campo("erro").hidden = false;
    }
  });
  formularioBanco();

  function botao(texto, acao) {
    const item = criar("button", "btn btn-sm btn-outline-secondary", texto);
    item.type = "button";
    item.addEventListener("click", acao);
    return item;
  }

  function metrica(rotulo, texto) {
    const item = criar("div");
    item.append(criar("dt", "muted", rotulo), criar("dd", "", texto));
    return item;
  }

  function simular(conta, usado, anterior) {
    const caixa = criar("details", "simulador-cartao");
    const rotulo = criar("label", "", "Valor da compra (R$)");
    const entrada = criar("input", "form-control");
    entrada.inputMode = "decimal";
    entrada.maxLength = 17;
    entrada.placeholder = "0,00";
    entrada.value = anterior?.valor || "";
    const resultado = criar("output", "muted");
    const calcular = () => {
      const valor = lerValor(entrada.value);
      const depois = conta.limite - usado - valor;
      const vencimento = dataCurta(faturaDe(hoje(), conta).vencimento);
      resultado.textContent = valor ? (depois < 0 ? "Excederia o limite em " + moeda(-depois) :
        "Restaria " + moeda(depois) + " de limite") + " · Primeira fatura vence em " + vencimento :
        "Veja o impacto no limite sem registrar a compra.";
    };
    rotulo.append(entrada);
    caixa.append(criar("summary", "", "Simular compra"), rotulo, resultado);
    caixa.open = Boolean(anterior?.aberto);
    entrada.addEventListener("input", calcular);
    calcular();
    return caixa;
  }

  return function renderizarBancos(mes) {
    const { config, lancamentos } = estado();
    const atual = hoje();
    const { inicio, fim } = periodos(mes);
    const contas = contasDisponiveis(config);
    previaCartao();
    const abertas = new Set([...el("contas").querySelectorAll(".banco-faturas[open]")].map((item) => item.dataset.conta));
    const simuladores = new Map([...el("contas").querySelectorAll(".simulador-cartao")].map((item) =>
      [item.closest("article").dataset.conta, { aberto: item.open, valor: item.querySelector("input").value }]));
    el("contas").replaceChildren(...contas.map((conta) => {
      const cartao = criar("article", "panel banco-card");
      cartao.dataset.conta = chaveBanco(conta.banco);
      const cab = criar("div", "panel-head");
      cab.append(criar("h2", "", conta.banco), botao("Editar", () => {
        formularioBanco(conta);
        campo("saldo").focus();
        el("banco-form").scrollIntoView({ block: "nearest" });
      }));
      const saldo = saldoConta(conta, lancamentos, atual);
      const fechamentoMes = saldoConta(conta, lancamentos, fim);
      const movimentos = lancamentos.filter((item) => pertence(item, conta) && movimentoConta(item) &&
        item.dia >= inicio && item.dia <= fim);
      const quantia = (tipo) => moeda(movimentos.filter((item) => item.tipo === tipo).reduce((soma, item) => soma + item.centavos, 0));
      const metricas = criar("dl", "banco-metricas");
      metricas.append(
        metrica("Saldo em conta hoje", saldo === null ? "—" : moeda(saldo)),
        metrica("Saldo no fim do mês", fechamentoMes === null ? "—" : moeda(fechamentoMes)),
        metrica("Créditos em conta no mês", quantia("entrada")),
        metrica("Débitos em conta no mês", quantia("despesa"))
      );
      cartao.append(cab, metricas);
      if (conta.credito) {
        const { faturas, usado } = posicaoCartao(conta, lancamentos, atual);
        const datas = "Fecha no dia " + conta.fechamento + " · vence no dia " + conta.vencimento;
        const limite = criar("dl", "banco-metricas limite-cartao");
        limite.append(metrica("Limite total", conta.limite == null ? "—" : moeda(conta.limite)),
          metrica("Limite usado", moeda(usado)),
          metrica("Limite disponível", conta.limite == null ? "—" : moeda(conta.limite - usado)));
        const detalhe = criar("details", "banco-faturas");
        detalhe.dataset.conta = chaveBanco(conta.banco);
        detalhe.open = abertas.has(detalhe.dataset.conta);
        detalhe.append(criar("summary", "", "Faturas"), criar("p", "muted", datas));
        const visiveis = faturas.filter((item) => item.aberto || item.vencimento.slice(0, 7) === mes);
        if (!visiveis.length) detalhe.append(criar("p", "muted", "Nenhuma fatura em aberto ou com vencimento neste mês."));
        for (const fatura of visiveis) {
          const linha = criar("div", "fatura-linha");
          const situacao = fatura.aberto ? (fatura.vencimento < atual ? "Vencida" : "Em aberto") : "Quitada";
          const nome = fatura.chave === "abertura" ? "Limite usado ao começar" : mesNome(fatura.vencimento.slice(0, 7), true);
          linha.append(criar("strong", "", nome + " · " + situacao),
            criar("small", "muted", "Vence em " + dataCurta(fatura.vencimento) + " · Total " + moeda(fatura.total) +
              " · Em aberto " + moeda(fatura.aberto)));
          if (fatura.aberto) linha.append(botao("Registrar pagamento", () => editar({
            banco: conta.banco, meio: "transferencia", quitacao: true, centavos: fatura.aberto,
            faturaAlvo: fatura.chave, descricao: "Pagamento de fatura", dia: atual
          })));
          detalhe.append(linha);
        }
        cartao.append(limite);
        if (conta.limite > 0) {
          const uso = criar("div", "uso-cartao");
          const barra = criar("progress");
          barra.max = conta.limite;
          barra.value = Math.min(usado, conta.limite);
          barra.setAttribute("aria-label", "Uso do limite de " + conta.banco);
          uso.append(barra, criar("span", "muted", new Intl.NumberFormat("pt-BR", { style: "percent", maximumFractionDigits: 1 })
            .format(usado / conta.limite) + " do limite usado"));
          cartao.append(uso);
        }
        cartao.append(detalhe);
        if (conta.limite != null) cartao.append(simular(conta, usado, simuladores.get(cartao.dataset.conta)));
      } else {
        cartao.append(criar("p", "muted sem-cartao", "Sem cartão de crédito cadastrado"));
      }
      return cartao;
    }));
    if (!contas.length) el("contas").append(criar("p", "muted", "Cadastre seu primeiro banco para acompanhar o saldo e as faturas."));
  };
}
