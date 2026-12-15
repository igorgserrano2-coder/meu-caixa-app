import { colorirBanco } from "./cores-banco.mjs";
import { chaveBanco, contasDisponiveis, saldoConta } from "./bancos.mjs";
import { categoriaRendimento, dataCurta, descricaoLinha, ehRendimento, mesNome, moeda, periodos } from "./recursos.mjs";

const urlCdi = "https://api.bcb.gov.br/dados/serie/bcdata.sgs.12/dados/ultimos/1?formato=json";
const percentual = (valor, maximo = 2) => (valor / 100).toLocaleString("pt-BR", {
  style: "percent", maximumFractionDigits: maximo
});

export function estimarRendimento(saldo, { percentual: percentualCdi, teto }, cdiDiario, diasUteis) {
  if (saldo == null || cdiDiario == null) return null;
  const base = Math.max(0, Math.min(saldo, teto ?? saldo));
  const taxaDiaria = cdiDiario / 100 * (percentualCdi / 10000);
  return Math.round(base * Math.expm1(diasUteis * Math.log1p(taxaDiaria)));
}

export function creditosRendimento(lancamentos, mes, banco = "") {
  return lancamentos.filter((item) => ehRendimento(item) && item.dia.startsWith(mes + "-") &&
    (!banco || chaveBanco(item.banco) === banco));
}

const somar = (linhas) => linhas.reduce((soma, item) => soma + item.centavos, 0);

export function montarInvestimentos({ el, criar, estado, editar, conectado }) {
  const campoBanco = el("investimentos-banco");
  const contasEl = el("investimentos-contas");
  const cdiEl = el("investimentos-cdi");
  const totalEl = el("investimentos-total");
  const evolucaoEl = el("investimentos-evolucao");
  const creditosEl = el("investimentos-creditos");
  let cdi = null;
  let proximaConsulta = 0;
  let consultando = false;
  let mes, atual;

  async function buscarCdi() {
    consultando = true;
    try {
      const resposta = await fetch(urlCdi, { credentials: "omit", signal: AbortSignal.timeout(8000) });
      if (!resposta.ok) throw new Error("Taxa indisponível");
      const [dados] = await resposta.json();
      const taxa = Number(dados?.valor);
      if (!dados?.valor || !Number.isFinite(taxa) || taxa < 0 || taxa > 1 ||
          !/^\d{2}\/\d{2}\/\d{4}$/.test(dados.data)) throw new Error("Taxa inválida");
      cdi = { taxa, data: dados.data };
      proximaConsulta = Date.now() + 60 * 60 * 1000;
    } catch {
      proximaConsulta = Date.now() + 60 * 1000;
    } finally {
      consultando = false;
      if (!el("investimentos").hidden) renderizar(mes, atual);
    }
  }

  function cartaoConta(conta, saldo) {
    const { rendimentoCdi: config } = conta;
    const cartao = criar("article", "investimento-conta");
    colorirBanco(cartao, conta.banco, conta.cores);
    const botao = criar("button", "btn btn-sm btn-outline-secondary", "Registrar rendimento");
    botao.type = "button";
    botao.disabled = !conectado();
    botao.setAttribute("aria-label", "Registrar rendimento em " + conta.banco);
    botao.addEventListener("click", () => editar({
      banco: conta.banco, categoria: categoriaRendimento, tipo: "entrada", meio: "outro",
      dia: atual, descricao: "Rendimento da conta"
    }));
    const topo = criar("div", "investimento-topo");
    const titulo = criar("div");
    const detalhe = percentual(config.percentual / 100) + " do CDI" +
      (config.teto == null ? "" : " · Até " + moeda(config.teto));
    titulo.append(criar("h3", "banco-nome", conta.banco), criar("small", "muted", detalhe));
    topo.append(titulo, botao);
    const metricas = criar("dl", "investimento-metricas");
    for (const [rotulo, valor] of [
      ["Saldo da conta", saldo],
      ["Estimativa por dia útil", estimarRendimento(saldo, config, cdi?.taxa, 1)],
      ["Estimativa em 21 dias úteis", estimarRendimento(saldo, config, cdi?.taxa, 21)]
    ]) {
      const item = criar("div");
      item.append(criar("dt", "muted", rotulo), criar("dd", "", valor == null ? "—" : moeda(valor)));
      metricas.append(item);
    }
    cartao.append(topo, metricas);
    return cartao;
  }

  function renderizar(mesEscolhido, dataAtual) {
    mes = mesEscolhido;
    atual = dataAtual;
    const { config, lancamentos } = estado();
    if (!consultando && Date.now() >= proximaConsulta) void buscarCdi();
    cdiEl.textContent = cdi ? "CDI diário de referência de " + percentual(cdi.taxa, 6) +
      " · Banco Central, " + cdi.data : consultando ? "Consultando o CDI no Banco Central…" :
      "CDI indisponível. A consulta será refeita automaticamente.";

    const contas = contasDisponiveis(config).filter((conta) => !conta.arquivado && conta.rendimentoCdi);
    const saldos = contas.map((conta) => [conta, saldoConta(conta, lancamentos, atual)]);
    const assinaturaContas = JSON.stringify([saldos, cdi, conectado(), atual]);
    if (contasEl.dataset.dados !== assinaturaContas) {
      contasEl.dataset.dados = assinaturaContas;
      contasEl.replaceChildren(...(saldos.length ? saldos.map(([conta, saldo]) => cartaoConta(conta, saldo)) :
        [criar("p", "muted", "Habilite o rendimento pelo CDI no cadastro da conta para começar.")]));
    }

    const registrados = lancamentos.filter(ehRendimento);
    const nomes = new Map([...contas, ...registrados].map(({ banco }) => [chaveBanco(banco), banco]));
    const opcoes = [...nomes].sort(([, a], [, b]) => a.localeCompare(b, "pt-BR"));
    const assinaturaOpcoes = JSON.stringify(opcoes);
    if (campoBanco.dataset.dados !== assinaturaOpcoes) {
      const selecionado = campoBanco.value;
      campoBanco.dataset.dados = assinaturaOpcoes;
      campoBanco.replaceChildren(new Option("Todos os bancos", ""), ...opcoes.map(([chave, nome]) => new Option(nome, chave)));
      campoBanco.value = nomes.has(selecionado) ? selecionado : "";
    }

    const banco = campoBanco.value;
    const linhas = creditosRendimento(registrados, mes, banco);
    const serie = Array.from({ length: 6 }, (_, i) => {
      const referencia = periodos(mes, i - 5).mes;
      return { referencia, valor: somar(creditosRendimento(registrados, referencia, banco)) };
    });
    const assinatura = JSON.stringify([serie, linhas, conectado()]);
    if (creditosEl.dataset.dados === assinatura) return;
    creditosEl.dataset.dados = assinatura;
    totalEl.textContent = moeda(somar(linhas)) + " em " + mesNome(mes, true);
    const maior = Math.max(1, ...serie.map(({ valor }) => valor));
    evolucaoEl.replaceChildren(...serie.map(({ referencia, valor }) => {
      const linha = criar("div", "investimento-mes");
      const trilho = criar("div", "investimento-trilho");
      const barra = criar("span");
      trilho.setAttribute("aria-hidden", "true");
      barra.style.width = (valor / maior * 100) + "%";
      trilho.append(barra);
      linha.append(criar("span", "", mesNome(referencia)), trilho, criar("strong", "", moeda(valor)));
      return linha;
    }));
    creditosEl.replaceChildren(...(linhas.length ? linhas.map((item) => {
      const linha = criar("div", "investimento-credito");
      const texto = criar("div");
      texto.append(criar("strong", "", descricaoLinha(item)),
        criar("small", "muted", item.banco + " · " + dataCurta(item.dia)));
      const botao = criar("button", "btn btn-sm btn-outline-secondary", "Editar");
      botao.type = "button";
      botao.disabled = !conectado();
      botao.addEventListener("click", () => editar(item));
      linha.append(texto, criar("strong", "value-in", "+ " + moeda(item.centavos)), botao);
      return linha;
    }) : [criar("p", "muted", "Nenhum rendimento creditado no período.")]));
  }

  campoBanco.addEventListener("change", () => renderizar(mes, atual));
  return renderizar;
}
