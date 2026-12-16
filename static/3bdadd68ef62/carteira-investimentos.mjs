import { chaveBanco, contasDisponiveis } from "./bancos.mjs";
import { colorirBanco } from "./cores-banco.mjs";
import { baixar, dataCurta, mesNome, moeda, novoId, periodos } from "./recursos.mjs";

const tiposAtivo = {
  caixinha: "Caixinha / Cofrinho", cdb: "CDB / RDB", "lci-lca": "LCI / LCA",
  tesouro: "Tesouro Direto", fundo: "Fundo", fii: "Fundo imobiliário (FII)",
  acao: "Ação", etf: "ETF", outro: "Outro"
};
const tiposComTicker = ["fii", "acao", "etf"];
const tiposComCotas = [...tiposComTicker, "fundo", "tesouro"];
const tiposComVencimento = ["cdb", "lci-lca", "tesouro"];
const exemplos = {
  caixinha: "Caixinha de emergência", cdb: "CDB de liquidez diária", "lci-lca": "LCI do banco",
  tesouro: "Tesouro IPCA+", fundo: "Fundo de renda fixa", fii: "Nome do fundo imobiliário",
  acao: "Nome da empresa", etf: "Nome do ETF", outro: "Nome do investimento"
};
const tiposMovimento = {
  aporte: "Aporte / compra", resgate: "Resgate / venda", dividendo: "Dividendo",
  rendimento: "Rendimento distribuído", jcp: "Juros sobre capital próprio", posicao: "Atualização de posição"
};
const ehProvento = (item) => ["dividendo", "rendimento", "jcp"].includes(item.tipo);
const somar = (itens, predicate) => itens.filter(predicate).reduce((total, item) => total + item.centavos, 0);

const indexadorDe = (ativo) => ativo.indexador || (ativo.cdi ? "cdi" : "");
const percentualAnual = (ativo) => (ativo.taxa ?? 0) / 10000;

export function calcularPosicao(ativo, movimentos, hoje, taxas = [], ipca = new Map()) {
  const itens = movimentos.filter((item) => item.ativo === ativo.id && item.dia <= hoje)
    .sort((a, b) => a.dia.localeCompare(b.dia));
  const posicao = itens.findLast(({ tipo }) => tipo === "posicao");
  const aportes = somar(itens, ({ tipo }) => tipo === "aporte");
  const resgates = somar(itens, ({ tipo }) => tipo === "resgate");
  const proventos = somar(itens, ehProvento);
  const posteriores = itens.filter((item) => !posicao || item.dia > posicao.dia);
  const caixaPorDia = new Map();
  for (const item of posteriores) {
    const delta = item.tipo === "aporte" ? item.centavos : item.tipo === "resgate" ? -item.centavos : 0;
    if (delta) caixaPorDia.set(item.dia, (caixaPorDia.get(item.dia) || 0) + delta);
  }
  const inicio = posicao?.dia || caixaPorDia.keys().next().value;
  const indexador = indexadorDe(ativo);
  const taxaAnualDiaria = Math.expm1(Math.log1p(percentualAnual(ativo)) / 252);
  const cobertura = Boolean(indexador && taxas.length && inicio && inicio >= taxas[0].dia &&
    (indexador !== "ipca" || ipca.size));
  const ate = ativo.vencimento && ativo.vencimento < hoje ? ativo.vencimento : hoje;
  const diasUteis = new Map();
  if (indexador === "ipca" && cobertura) {
    for (const { dia } of taxas) {
      const mes = dia.slice(0, 7);
      diasUteis.set(mes, (diasUteis.get(mes) || 0) + 1);
    }
  }
  const taxasPorDia = new Map();
  for (const { dia, taxa } of cobertura ? taxas : []) {
    if (dia <= inicio || dia > ate) continue;
    const mes = dia.slice(0, 7);
    const indice = ipca.get(mes);
    if (indexador === "cdi") taxasPorDia.set(dia, taxa / 100 * ativo.cdi / 10000);
    if (indexador === "prefixado") taxasPorDia.set(dia, taxaAnualDiaria);
    if (indexador === "ipca" && indice != null) {
      const inflacaoDiaria = Math.expm1(Math.log1p(indice / 100) / diasUteis.get(mes));
      taxasPorDia.set(dia, taxaAnualDiaria + inflacaoDiaria + taxaAnualDiaria * inflacaoDiaria);
    }
  }
  const datas = [...new Set([...caixaPorDia.keys(), ...taxasPorDia.keys()])].sort();
  let saldo = posicao?.centavos ?? 0;
  let juros = 0;
  for (const dia of datas) {
    const juro = Math.max(0, saldo) * (taxasPorDia.get(dia) || 0);
    juros += juro;
    saldo += juro + (caixaPorDia.get(dia) || 0);
  }
  const referenciaUnidades = itens.findLast((item) => item.tipo === "posicao" && item.unidades != null);
  const negociacoes = itens.filter((item) => ["aporte", "resgate"].includes(item.tipo) &&
    (!referenciaUnidades || item.dia > referenciaUnidades.dia));
  const unidades = negociacoes.every((item) => item.unidades != null) && (referenciaUnidades || negociacoes.length)
    ? negociacoes.reduce((total, item) => total + (item.tipo === "aporte" ? item.unidades : -item.unidades),
      referenciaUnidades?.unidades ?? 0) : null;
  const valor = saldo >= 0 && inicio ? Math.round(saldo) : null;
  return { valor, aportes, resgates, proventos, posicao, unidades: unidades >= 0 ? unidades : null, juros: Math.round(juros), cobertura, estimada: taxasPorDia.size > 0,
    ateCalculado: [...taxasPorDia.keys()].at(-1),
    resultado: valor == null || (!aportes && posicao) ? null : valor + resgates + proventos - aportes };
}

export function calcularMes(ativo, movimentos, mes, hoje, taxas = [], ipca = new Map()) {
  const periodo = periodos(mes);
  if (periodo.inicio > hoje) return null;
  const fim = periodo.fim > hoje ? hoje : periodo.fim;
  const abertura = calcularPosicao(ativo, movimentos, periodos(mes, -1).fim, taxas, ipca);
  const fechamento = calcularPosicao(ativo, movimentos, fim, taxas, ipca);
  const aportes = fechamento.aportes - abertura.aportes;
  const resgates = fechamento.resgates - abertura.resgates;
  const proventos = fechamento.proventos - abertura.proventos;
  if (fechamento.valor == null && !aportes && !resgates && !proventos) return null;
  const posicaoNoMes = fechamento.posicao?.dia >= periodo.inicio;
  const baseSemAportes = fechamento.posicao && !fechamento.aportes && abertura.valor == null;
  const temIndiceDoMes = fechamento.cobertura && (indexadorDe(ativo) !== "ipca" || ipca.has(mes));
  const podeCalcular = fechamento.valor != null && (temIndiceDoMes || posicaoNoMes) && !baseSemAportes;
  return { mes, fim, valor: fechamento.valor, aportes, resgates, proventos,
    resultado: podeCalcular ? fechamento.valor - (abertura.valor ?? 0) - aportes + resgates + proventos : null,
    informado: posicaoNoMes, estimado: fechamento.estimada && fechamento.ateCalculado >= periodo.inicio,
    referencia: fechamento.ateCalculado, posicao: posicaoNoMes ? fechamento.posicao : null };
}

async function consultarTaxas(hoje, serie = 12) {
  const inicio = new Date(hoje + "T12:00:00Z");
  inicio.setUTCFullYear(inicio.getUTCFullYear() - 2);
  const parametros = new URLSearchParams({
    formato: "json", dataInicial: dataCurta(inicio.toISOString().slice(0, 10)), dataFinal: dataCurta(hoje)
  });
  const resposta = await fetch("https://api.bcb.gov.br/dados/serie/bcdata.sgs." + serie + "/dados?" + parametros, {
    credentials: "omit", signal: AbortSignal.timeout(8000)
  });
  if (!resposta.ok) throw new Error("CDI indisponível.");
  const dados = await resposta.json();
  return dados.filter(({ data, valor }) => /^\d{2}\/\d{2}\/\d{4}$/.test(data) &&
    valor != null && valor !== "" && (serie === 12 ? Number(valor) >= 0 && Number(valor) <= 1 : Number(valor) > -100 && Number(valor) <= 100))
    .map(({ data, valor }) => ({ dia: data.split("/").reverse().join("-"), taxa: Number(valor) }))
    .sort((a, b) => a.dia.localeCompare(b.dia));
}

export function montarCarteiraInvestimentos({ el, criar, estado, api, mensagem, dialogo, conectado, lerValor }) {
  const cadastro = el("investimento-editor");
  const movimento = el("investimento-mov-editor");
  const status = el("carteira-investimentos-status");
  const filtro = el("investimento-filtro");
  const filtroHistorico = el("investimento-filtro-historico");
  const listaAtivos = el("investimento-ativos");
  const historico = el("investimento-historico");
  const novo = el("investimento-novo");
  let registros = [];
  let taxas = [];
  let ipca = new Map();
  let consultando = false;
  let buscandoTaxas = false;
  let carregou = false;
  let revisao = 0;
  let proximaCarga = 0;
  let proximaTaxa = 0;
  let erroCarga = "";
  let ativoEmEdicao, idPrimeiroAporte, movimentoEmEdicao, tipoEmMovimento, mes, hoje;

  const preencher = (campo, opcoes) => campo.replaceChildren(...opcoes.map(([id, nome]) => new Option(nome, id)));
  preencher(el("investimento-tipo"), Object.entries(tiposAtivo));
  preencher(el("investimento-mov-tipo"), Object.entries(tiposMovimento));

  function erro(id, texto = "") {
    el(id).textContent = texto;
    el(id).hidden = !texto;
  }

  function botao(rotulo, executar) {
    const btn = criar("button", "btn btn-outline-secondary btn-sm", rotulo);
    btn.type = "button";
    btn.disabled = !conectado();
    btn.addEventListener("click", executar);
    return btn;
  }

  function exibirCampo(id, visivel, obrigatorio = false) {
    const campo = el(id);
    campo.closest("label").hidden = !visivel;
    campo.disabled = !visivel;
    campo.required = visivel && obrigatorio;
  }

  function ajustarCadastro() {
    const tipo = el("investimento-tipo").value;
    const ticker = tiposComTicker.includes(tipo);
    const admiteCdi = !ticker || (ativoEmEdicao?.tipo === tipo && ativoEmEdicao.cdi != null);
    const indexador = admiteCdi ? el("investimento-indexador").value : "";
    const cdi = indexador === "cdi";
    const taxa = indexador === "prefixado" || indexador === "ipca";
    el("investimento-nome").placeholder = exemplos[tipo];
    el("investimento-instituicao-rotulo").textContent = ticker || tipo === "fundo" ? "Corretora ou instituição" : "Banco ou instituição";
    el("investimento-codigo-rotulo").textContent = ticker ? "Ticker" : tipo === "fundo" ? "Código ou CNPJ do fundo" : "Código da aplicação";
    el("investimento-codigo").placeholder = ticker ? "Ex. " + ({ fii: "HGLG11", acao: "PETR4", etf: "BOVA11" })[tipo] : "Opcional";
    exibirCampo("investimento-codigo", ticker || tipo === "fundo" || tipo === "outro" || tiposComVencimento.includes(tipo) || Boolean(ativoEmEdicao?.codigo));
    exibirCampo("investimento-vencimento", tiposComVencimento.includes(tipo));
    el("investimento-indexacao").hidden = !admiteCdi;
    el("investimento-indexador").disabled = !admiteCdi;
    exibirCampo("investimento-cdi", cdi, true);
    exibirCampo("investimento-taxa", taxa, true);
    el("investimento-taxa-rotulo").textContent = indexador === "ipca" ? "Taxa acima do IPCA (% a.a.)" : "Taxa prefixada (% a.a.)";
    const ajuda = el("investimento-cadastro-ajuda");
    ajuda.hidden = !cdi && !taxa;
    ajuda.textContent = cdi ? "O CDI é calculado automaticamente após o aporte." :
      "O app calcula a estimativa bruta pela taxa cadastrada. Use o extrato para corrigir a posição.";
    el("investimento-aporte-inicial").hidden = Boolean(ativoEmEdicao?.versao);
    exibirCampo("investimento-aporte-unidades", !ativoEmEdicao?.versao && tiposComCotas.includes(tipo));
  }

  function editarAtivo(item = {}) {
    ativoEmEdicao = { id: novoId(), registro: "ativo", ...item };
    idPrimeiroAporte = novoId();
    el("investimento-form").reset();
    el("investimento-aporte-dia").max = hoje;
    el("investimento-aporte-dia").value = hoje;
    el("investimento-editor-titulo").textContent = item.versao ? "Editar aplicação" : "Nova aplicação";
    for (const campo of ["nome", "instituicao", "codigo"]) el("investimento-" + campo).value = item[campo] || "";
    el("investimento-tipo").value = item.tipo || "caixinha";
    el("investimento-cdi").value = item.cdi == null ? "" : item.cdi / 100;
    el("investimento-indexador").value = item.indexador ?? (item.cdi != null ? "cdi" : "");
    el("investimento-taxa").value = item.taxa == null ? "" : item.taxa / 100;
    el("investimento-vencimento").value = item.vencimento || "";
    ajustarCadastro();
    el("investimento-arquivar").hidden = !item.versao;
    el("investimento-arquivar").textContent = item.arquivado ? "Reativar" : "Arquivar";
    erro("investimento-erro");
    cadastro.showModal();
  }

  function compararPosicao() {
    const saida = el("investimento-mov-comparacao");
    saida.hidden = true;
    if (el("investimento-mov-tipo").value !== "posicao") return;
    const data = el("investimento-mov-dia").value;
    const valor = lerValor(el("investimento-mov-valor").value);
    const ativo = registros.find((item) => item.id === movimentoEmEdicao.ativo);
    if (!data || valor == null || !ativo) return;
    const semCorrecao = registros.filter((item) => item.registro === "movimento" && item.id !== movimentoEmEdicao.id);
    const anterior = calcularPosicao(ativo, semCorrecao, data, taxas, ipca);
    if (anterior.valor == null) return;
    saida.hidden = false;
    saida.textContent = (anterior.estimada ? "Posição estimada " : "Posição calculada ") + moeda(anterior.valor) +
      " · Extrato " + moeda(valor) + " · Diferença " + moeda(valor - anterior.valor);
  }

  function ajustarMovimento() {
    const tipo = el("investimento-mov-tipo").value;
    const posicao = tipo === "posicao";
    const permiteUnidades = posicao || (["aporte", "resgate"].includes(tipo) &&
      (tiposComCotas.includes(tipoEmMovimento) || movimentoEmEdicao.unidades != null));
    exibirCampo("investimento-mov-unidades", permiteUnidades);
    el("investimento-mov-unidades").min = posicao ? "0" : "0.000001";
    el("investimento-mov-unidades-rotulo").textContent = posicao ? "Quantidade de cotas ou ações" :
      tipo === "aporte" ? "Quantidade comprada" : "Quantidade vendida ou resgatada";
    el("investimento-mov-valor-rotulo").textContent = posicao ? "Valor total da posição (R$)" : "Valor (R$)";
    el("investimento-mov-ajuda").textContent = posicao ?
      "Informe o valor total ao fim dessa data. Ele será a nova referência da aplicação." :
      "Registre o valor efetivo. Esta movimentação é da carteira de investimentos.";
    compararPosicao();
  }

  function editarMovimento(ativo, item = {}) {
    movimentoEmEdicao = { id: novoId(), registro: "movimento", ativo: ativo.id, ...item };
    tipoEmMovimento = ativo.tipo;
    el("investimento-mov-form").reset();
    el("investimento-mov-titulo").textContent = ativo.nome;
    el("investimento-mov-tipo").value = item.tipo || "aporte";
    el("investimento-mov-dia").max = hoje;
    el("investimento-mov-dia").value = item.dia || hoje;
    el("investimento-mov-valor").value = item.centavos == null ? "" : (item.centavos / 100).toFixed(2).replace(".", ",");
    el("investimento-mov-unidades").value = item.unidades == null ? "" : item.unidades / 1000000;
    el("investimento-mov-nota").value = item.nota || "";
    el("investimento-mov-excluir").hidden = !item.versao;
    ajustarMovimento();
    erro("investimento-mov-erro");
    movimento.showModal();
  }

  async function salvar(item, metodo = item.versao ? "PUT" : "POST") {
    const salvo = await api("investimentos", metodo, item);
    revisao++;
    registros = registros.filter(({ id }) => id !== item.id);
    if (salvo) {
      const { aporteInicial, ...registro } = salvo;
      if (aporteInicial) registros = registros.filter(({ id }) => id !== aporteInicial.id).concat(aporteInicial);
      registros.push(registro);
    }
    proximaCarga = 0;
    renderizar(mes, hoje);
  }

  function acao(form, idErro, executar) {
    el(form).addEventListener("submit", async (evento) => {
      evento.preventDefault();
      const formulario = evento.currentTarget;
      if (formulario.inert) return;
      formulario.inert = true;
      erro(idErro);
      try { await executar(); }
      catch (falha) { erro(idErro, falha.message); }
      finally { formulario.inert = false; }
    });
  }

  acao("investimento-form", "investimento-erro", async () => {
    const codigo = el("investimento-codigo");
    const cdi = el("investimento-cdi");
    const taxa = el("investimento-taxa");
    const vencimento = el("investimento-vencimento");
    const indexador = el("investimento-indexador");
    const valor = el("investimento-aporte-valor").value.trim();
    const unidades = el("investimento-aporte-unidades");
    const quantidade = unidades.disabled || !unidades.value ? null : Math.round(unidades.valueAsNumber * 1000000);
    let aporteInicial;
    if (!ativoEmEdicao.versao && (valor || quantidade != null)) {
      const centavos = lerValor(valor);
      const dia = el("investimento-aporte-dia").value;
      if (!centavos || !dia) throw new Error("Informe a data e um valor maior que zero para o primeiro aporte.");
      aporteInicial = { id: idPrimeiroAporte, dia, centavos, unidades: quantidade };
    }
    await salvar({
      ...ativoEmEdicao, nome: el("investimento-nome").value.trim(), tipo: el("investimento-tipo").value,
      instituicao: el("investimento-instituicao").value.trim(), codigo: codigo.disabled ? "" : codigo.value.trim(),
      indexador: indexador.disabled ? "" : indexador.value,
      cdi: cdi.disabled ? null : Math.round(cdi.valueAsNumber * 100),
      taxa: taxa.disabled ? null : Math.round(taxa.valueAsNumber * 100),
      vencimento: vencimento.disabled ? "" : vencimento.value,
      ...(aporteInicial ? { aporteInicial } : {})
    });
    cadastro.close();
    mensagem(aporteInicial ? "Aplicação e primeiro aporte salvos." : "Aplicação salva.");
  });

  acao("investimento-mov-form", "investimento-mov-erro", async () => {
    const tipo = el("investimento-mov-tipo").value;
    const valor = lerValor(el("investimento-mov-valor").value);
    const unidades = el("investimento-mov-unidades");
    if (valor == null || (tipo !== "posicao" && !valor)) throw new Error("Confira o valor da movimentação.");
    await salvar({
      ...movimentoEmEdicao, tipo, dia: el("investimento-mov-dia").value,
      centavos: valor, unidades: !unidades.disabled && unidades.value ? Math.round(unidades.valueAsNumber * 1000000) : null,
      nota: el("investimento-mov-nota").value.trim()
    });
    movimento.close();
    mensagem("Movimentação salva.");
  });

  el("investimento-arquivar").addEventListener("click", async ({ currentTarget }) => {
    const item = ativoEmEdicao;
    currentTarget.disabled = true;
    try {
      if (!item.arquivado && !await dialogo("Arquivar aplicação?", "O histórico de " + item.nome + " será preservado.", [], "Arquivar")) return;
      await salvar({ ...item, arquivado: !item.arquivado });
      cadastro.close();
    } catch (falha) { erro("investimento-erro", falha.message); }
    finally { currentTarget.disabled = false; }
  });

  el("investimento-mov-excluir").addEventListener("click", async ({ currentTarget }) => {
    const item = movimentoEmEdicao;
    currentTarget.disabled = true;
    try {
      if (!await dialogo("Excluir movimentação?", tiposMovimento[item.tipo] + " · " + moeda(item.centavos) +
        " · " + dataCurta(item.dia) + ". A posição será recalculada.", [], "Excluir", true)) return;
      await salvar(item, "DELETE");
      movimento.close();
    } catch (falha) { erro("investimento-mov-erro", falha.message); }
    finally { currentTarget.disabled = false; }
  });

  async function carregar() {
    const versao = revisao;
    consultando = true;
    try {
      const atualizados = await api("investimentos");
      if (versao === revisao) registros = atualizados;
      carregou = true;
      erroCarga = "";
    } catch (falha) { erroCarga = falha.message; }
    finally {
      consultando = false;
      proximaCarga = versao === revisao ? Date.now() + 15000 : 0;
      if (!el("investimentos").hidden) renderizar(mes, hoje);
    }
  }

  async function carregarTaxas() {
    buscandoTaxas = true;
    try {
      const [diarias, mensais] = await Promise.allSettled([consultarTaxas(hoje), consultarTaxas(hoje, 433)]);
      if (diarias.status === "fulfilled") taxas = diarias.value;
      if (mensais.status === "fulfilled") ipca = new Map(mensais.value.map(({ dia, taxa }) => [dia.slice(0, 7), taxa]));
      proximaTaxa = Date.now() + (diarias.status === "fulfilled" && mensais.status === "fulfilled" ? 3600000 : 60000);
    } catch { proximaTaxa = Date.now() + 60000; }
    finally {
      buscandoTaxas = false;
      if (!el("investimentos").hidden) renderizar(mes, hoje);
    }
  }

  function cartao(ativo, dados, banco) {
    const card = criar("article", "investimento-conta");
    if (ativo.instituicao) colorirBanco(card, ativo.instituicao, banco?.cores);
    const topo = criar("div", "investimento-topo");
    const nome = criar("div");
    nome.append(criar("h3", "banco-nome", ativo.nome), criar("small", "muted",
      [tiposAtivo[ativo.tipo], ativo.instituicao, ativo.codigo, ativo.cdi && (ativo.cdi / 100).toLocaleString("pt-BR") + "% do CDI"].filter(Boolean).join(" · ")));
    const acoes = criar("div", "investimento-acoes");
    if (!ativo.arquivado) acoes.append(botao("Movimentar", () => editarMovimento(ativo)));
    acoes.append(botao(ativo.arquivado ? "Editar / reativar" : "Editar", () => editarAtivo(ativo)));
    topo.append(nome, acoes);
    const metricas = criar("dl", "investimento-metricas");
    for (const [rotulo, valor] of [
      [(dados.estimada ? "Posição estimada" : dados.posicao ? "Posição" : "Saldo dos aportes e resgates"), dados.valor],
      ["Aportes", dados.aportes], ["Proventos recebidos", dados.proventos], ["Resultado total", dados.resultado]
    ]) {
      const metrica = criar("div");
      metrica.append(criar("dt", "muted", rotulo), criar("dd", "", valor == null ? "—" : moeda(valor)));
      metricas.append(metrica);
    }
    card.append(topo, metricas);
    const notas = [];
    if (dados.posicao) notas.push("Posição informada em " + dataCurta(dados.posicao.dia));
    if (!dados.posicao && !dados.cobertura) notas.push("Informe a posição pelo extrato para acompanhar a variação");
    if (dados.unidades != null) notas.push((dados.unidades / 1000000).toLocaleString("pt-BR", { maximumFractionDigits: 6 }) + " cotas ou ações registradas");
    if (ativo.vencimento) notas.push("Vencimento " + dataCurta(ativo.vencimento));
    if (ativo.taxa != null) {
      const taxa = (ativo.taxa / 100).toLocaleString("pt-BR") + "% a.a.";
      notas.push(ativo.indexador === "ipca" ? "IPCA + " + taxa : "Prefixada a " + taxa);
    }
    if (dados.ateCalculado) notas.push("Rendimento bruto até " + dataCurta(dados.ateCalculado) + " · " + moeda(dados.juros));
    else if (!dados.cobertura && indexadorDe(ativo) && taxas.length && dados.valor != null) {
      notas.push("Confira a data de referência e a cobertura dos índices");
    }
    card.append(criar("small", "muted investimento-referencia", notas.join(" · ")));
    return card;
  }

  function renderizarMeses(ativos, movimentos) {
    const corpo = el("investimento-evolucao-mensal");
    const meses = Array.from({ length: 6 }, (_, i) => periodos(mes, -i).mes);
    const serie = meses.map((referencia) => ({
      referencia, registros: ativos.map((ativo) => calcularMes(ativo, movimentos, referencia, hoje, taxas, ipca)).filter(Boolean)
    }));
    const assinatura = JSON.stringify([serie, ativos.map(({ id, versao }) => [id, versao]), conectado(), hoje]);
    if (corpo.dataset.dados === assinatura) return;
    corpo.dataset.dados = assinatura;
    corpo.replaceChildren(...serie.map(({ referencia, registros }) => {
      const linha = criar("tr");
      const soma = (campo, incompleto = false) => {
        const valores = registros.map((item) => item[campo]).filter((valor) => valor != null);
        if (!valores.length || (incompleto && valores.length < registros.length)) return "—";
        return moeda(valores.reduce((total, valor) => total + valor, 0));
      };
      const data = periodos(referencia).fim;
      const tipo = registros.some(({ estimado }) => estimado) ? "Estimativa bruta" :
        registros.some(({ informado }) => informado) ? "Posição informada" : "Movimentações";
      const rotulo = criar("th", "", mesNome(referencia, true));
      rotulo.scope = "row";
      if (registros.length) rotulo.append(criar("small", "muted", tipo));
      linha.append(rotulo, ...["aportes", "resgates", "proventos", "valor", "resultado"]
        .map((campo) => criar("td", "value-col", soma(campo, campo === "resultado" || campo === "valor"))));
      const acao = criar("td");
      if (ativos.length === 1 && periodos(referencia).inicio <= hoje && !ativos[0].arquivado) {
        const [registro] = registros;
        acao.append(botao("Corrigir posição", () => editarMovimento(ativos[0], registro?.posicao ||
          { tipo: "posicao", dia: data < hoje ? data : hoje })));
      }
      linha.append(acao);
      return linha;
    }));
  }

  function renderizar(mesEscolhido, dataAtual) {
    mes = mesEscolhido;
    hoje = dataAtual;
    const ativos = registros.filter((item) => item.registro === "ativo");
    const movimentos = registros.filter((item) => item.registro === "movimento");
    if (!consultando && conectado() && Date.now() >= proximaCarga) void carregar();
    const usaIndices = ativos.some(indexadorDe);
    if (usaIndices && !buscandoTaxas && Date.now() >= proximaTaxa) void carregarTaxas();
    novo.disabled = !conectado() || !carregou;
    const referenciaCdi = taxas.at(-1)?.dia;
    status.textContent = erroCarga || (!carregou ? "Carregando aplicações…" :
      referenciaCdi ? "Dias úteis publicados até " + dataCurta(referenciaCdi) +
        (ipca.size ? " · IPCA até " + mesNome([...ipca.keys()].at(-1), true) : " · IPCA indisponível") :
      buscandoTaxas ? "Consultando índices no Banco Central…" :
      usaIndices ? "Histórico dos índices indisponível no momento." : "");

    const nomes = new Map(ativos.map((item) => [item.id, item]));
    const lista = ativos.filter((item) => filtro.value === "todas" || item.arquivado === (filtro.value === "arquivadas"));
    const posicoes = lista.map((ativo) => [ativo, calcularPosicao(ativo, movimentos, hoje, taxas, ipca)]);
    const bancos = contasDisponiveis(estado().config);
    const assinatura = JSON.stringify([posicoes, bancos.map(({ banco, cores }) => [banco, cores]), conectado(), carregou]);
    if (listaAtivos.dataset.dados !== assinatura) {
      listaAtivos.dataset.dados = assinatura;
      listaAtivos.replaceChildren(...(posicoes.length ? posicoes.map(([ativo, dados]) =>
        cartao(ativo, dados, bancos.find(({ banco }) => chaveBanco(banco) === chaveBanco(ativo.instituicao))))
        : [criar("p", "muted", carregou ? "Nenhuma aplicação nesta seleção." : "Buscando suas aplicações…")]));
    }
    const dados = posicoes.map(([, item]) => item);
    const patrimonio = dados.filter(({ valor }) => valor != null);
    const resultados = dados.filter(({ resultado }) => resultado != null);
    const total = (itens, chave) => itens.length ? moeda(itens.reduce((soma, item) => soma + item[chave], 0)) : "—";
    el("investimento-patrimonio").textContent = total(patrimonio, "valor");
    el("investimento-resultado").textContent = total(resultados, "resultado");
    el("investimento-proventos").textContent = moeda(somar(movimentos, (item) =>
      ehProvento(item) && item.dia.startsWith(mes + "-") && lista.some(({ id }) => id === item.ativo)));

    const opcoes = ativos.map(({ id, nome }) => [id, nome]);
    const opcoesChave = JSON.stringify(opcoes);
    if (filtroHistorico.dataset.dados !== opcoesChave) {
      const anterior = filtroHistorico.value;
      filtroHistorico.dataset.dados = opcoesChave;
      preencher(filtroHistorico, [["", "Todas as aplicações"], ...opcoes]);
      filtroHistorico.value = nomes.has(anterior) ? anterior : "";
    }
    const filtrados = movimentos.filter((item) => !filtroHistorico.value || item.ativo === filtroHistorico.value);
    renderizarMeses(filtroHistorico.value ? [nomes.get(filtroHistorico.value)] : lista, filtrados);
    const serie = Array.from({ length: 6 }, (_, i) => {
      const referencia = periodos(mes, i - 5).mes;
      return { referencia, valor: somar(filtrados, (item) => ehProvento(item) && item.dia.startsWith(referencia + "-")) };
    });
    const serieEl = el("investimento-proventos-serie");
    const assinaturaSerie = JSON.stringify(serie);
    if (serieEl.dataset.dados !== assinaturaSerie) {
      serieEl.dataset.dados = assinaturaSerie;
      const maior = Math.max(1, ...serie.map(({ valor }) => valor));
      serieEl.replaceChildren(...serie.map(({ referencia, valor }) => {
        const linha = criar("div", "investimento-mes");
        const trilho = criar("div", "investimento-trilho");
        trilho.setAttribute("aria-hidden", "true");
        const barra = criar("span");
        barra.style.width = (100 * valor / maior) + "%";
        trilho.append(barra);
        linha.append(criar("span", "", mesNome(referencia)), trilho, criar("strong", "", moeda(valor)));
        return linha;
      }));
    }
    const visiveis = filtrados.filter((item) => item.dia.startsWith(mes + "-"))
      .sort((a, b) => b.dia.localeCompare(a.dia));
    el("investimento-csv").disabled = !visiveis.length;
    const assinaturaHistorico = JSON.stringify([mes, visiveis, opcoesChave, conectado()]);
    if (historico.dataset.dados === assinaturaHistorico) return;
    historico.dataset.dados = assinaturaHistorico;
    historico.replaceChildren(...(visiveis.length ? visiveis.map((item) => {
      const ativo = nomes.get(item.ativo);
      const linha = criar("div", "investimento-credito");
      const texto = criar("div");
      texto.append(criar("strong", "", tiposMovimento[item.tipo]),
        criar("small", "muted", [ativo.nome, dataCurta(item.dia), item.nota].filter(Boolean).join(" · ")));
      linha.append(texto, criar("strong", ehProvento(item) ? "value-in" : "", moeda(item.centavos)),
        botao("Editar", () => editarMovimento(ativo, item)));
      return linha;
    }) : [criar("p", "muted", "Nenhuma movimentação no mês selecionado.")]));
    el("investimento-csv").onclick = () => {
      const celular = (texto) => '"' + String(texto).replace(/^[=+@-]/, "'$&").replaceAll('"', '""') + '"';
      const dados = visiveis.map((item) => [item.dia, nomes.get(item.ativo).nome, tiposMovimento[item.tipo],
        (item.centavos / 100).toFixed(2).replace(".", ","), item.nota]);
      const csv = [["Data", "Aplicação", "Tipo", "Valor (R$)", "Observação"], ...dados]
        .map((linha) => linha.map(celular).join(";")).join("\n");
      baixar("investimentos-" + mes + ".csv", "\uFEFF" + csv, "text/csv;charset=utf-8");
    };
  }

  novo.addEventListener("click", () => editarAtivo());
  for (const id of ["investimento-tipo", "investimento-indexador"]) el(id).addEventListener("change", ajustarCadastro);
  el("investimento-mov-tipo").addEventListener("change", ajustarMovimento);
  for (const id of ["investimento-mov-valor", "investimento-mov-dia"]) el(id).addEventListener("input", compararPosicao);
  for (const campo of [filtro, filtroHistorico]) campo.addEventListener("change", () => renderizar(mes, hoje));
  return { renderizar, editarAtivo };
}
