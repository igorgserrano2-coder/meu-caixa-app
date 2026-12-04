import { lerValor, normalizar } from "./frase.mjs";
import { dataCurta, faturaDe, mesNome, moeda, periodos } from "./recursos.mjs";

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
  const eventos = itens
    .map((item) => ({ item, data: inicioGrupo.get(item.grupo) || item.dia }))
    .filter(({ data }) => data <= dataAtual)
    .sort((a, b) => a.data.localeCompare(b.data) || Number(Boolean(a.item.quitacao)) - Number(Boolean(b.item.quitacao)));
  for (const { item } of eventos) {
    if (item.quitacao) {
      let pagamento = item.centavos;
      for (const fatura of [...faturas.values()].sort((a, b) => a.vencimento.localeCompare(b.vencimento))) {
        if (!pagamento || fatura.competencia > faturaDe(item.dia, conta).competencia) break;
        const aplicado = Math.min(pagamento, Math.max(0, fatura.total - fatura.pago));
        fatura.pago += aplicado;
        pagamento -= aplicado;
      }
    } else {
      const prazo = faturaDe(item.dia, conta);
      const fatura = faturas.get(prazo.competencia) || { ...prazo, total: 0, pago: 0 };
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
    campo("fechamento").value = conta.fechamento || "";
    campo("vencimento").value = conta.vencimento || "";
    campo("erro").hidden = true;
    mostrarCartao();
  }

  campo("cancelar").addEventListener("click", () => formularioBanco());
  campo("credito").addEventListener("change", mostrarCartao);
  formulario("banco-form", async () => {
    campo("erro").hidden = true;
    try {
      const banco = campo("nome").value.trim().replace(/\s+/g, " ");
      const dataSaldo = campo("data").value;
      const texto = campo("saldo").value.trim().replace(/^−/, "-");
      const saldo = lerValor(texto.replace(/^[-+]\s*/, ""));
      if (!banco || !dataSaldo || saldo === null) throw new Error("Confira o nome, a data e o saldo inicial.");
      const credito = campo("credito").checked;
      const limite = credito ? lerValor(campo("limite").value) : null;
      if (credito && limite === null) throw new Error("Informe o limite do cartão em reais.");
      const conta = { banco, dataSaldo, saldoInicial: texto.startsWith("-") ? -saldo : saldo, credito, limite };
      if (credito) {
        conta.fechamento = campo("fechamento").valueAsNumber;
        conta.vencimento = campo("vencimento").valueAsNumber;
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

  return function renderizarBancos(mes) {
    const { config, lancamentos } = estado();
    const atual = hoje();
    const { inicio, fim } = periodos(mes);
    const contas = contasDisponiveis(config);
    const abertas = new Set([...el("contas").querySelectorAll("details[open]")].map((item) => item.dataset.conta));
    el("contas").replaceChildren(...contas.map((conta) => {
      const cartao = criar("article", "panel banco-card");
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
          linha.append(criar("strong", "", mesNome(fatura.vencimento.slice(0, 7), true) + " · " + situacao),
            criar("small", "muted", "Vence em " + dataCurta(fatura.vencimento) + " · Total " + moeda(fatura.total) +
              " · Em aberto " + moeda(fatura.aberto)));
          detalhe.append(linha);
        }
        if (usado) detalhe.append(botao("Registrar pagamento de fatura", () =>
          editar({ banco: conta.banco, meio: "transferencia", quitacao: true, descricao: "Pagamento de fatura", dia: atual })));
        cartao.append(limite, detalhe);
      } else {
        cartao.append(criar("p", "muted sem-cartao", "Sem cartão de crédito cadastrado"));
      }
      return cartao;
    }));
    if (!contas.length) el("contas").append(criar("p", "muted", "Cadastre seu primeiro banco para acompanhar o saldo e as faturas."));
  };
}
