import { chaveBanco, contasDisponiveis } from "./bancos.mjs";
import { colorirBanco } from "./cores-banco.mjs";
import { baixar, dataCurta, mesNome, moeda, novoId, periodos } from "./recursos.mjs";

const tiposAtivo = {
  caixinha: "Caixinha / Cofrinho", cdb: "CDB / RDB", "lci-lca": "LCI / LCA",
  tesouro: "Tesouro Direto", fundo: "Fundo", fii: "Fundo imobiliário (FII)",
  acao: "Ação", etf: "ETF", outro: "Outro"
};
const tiposMovimento = {
  aporte: "Aporte / compra", resgate: "Resgate / venda", dividendo: "Dividendo",
  rendimento: "Rendimento distribuído", jcp: "Juros sobre capital próprio", posicao: "Atualização de posição"
};
const ehProvento = (item) => ["dividendo", "rendimento", "jcp"].includes(item.tipo);
const somar = (itens, predicate) => itens.filter(predicate).reduce((total, item) => total + item.centavos, 0);

export function calcularPosicao(ativo, movimentos, hoje, taxas = []) {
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
  const coberturaCdi = Boolean(ativo.cdi && taxas.length && inicio >= taxas[0].dia);
  const taxasPorDia = new Map(coberturaCdi
    ? taxas.filter(({ dia }) => dia <= hoje && dia > inicio).map(({ dia, taxa }) => [dia, taxa]) : []);
  const datas = [...new Set([...caixaPorDia.keys(), ...taxasPorDia.keys()])].sort();
  let saldo = posicao?.centavos ?? 0;
  let juros = 0;
  for (const dia of datas) {
    const juro = Math.max(0, saldo) * (taxasPorDia.get(dia) || 0) / 100 * (ativo.cdi || 0) / 10000;
    juros += juro;
    saldo += juro + (caixaPorDia.get(dia) || 0);
  }
  const valor = saldo >= 0 && inicio ? Math.round(saldo) : null;
  return { valor, aportes, resgates, proventos, posicao, juros: Math.round(juros), coberturaCdi, estimada: taxasPorDia.size > 0,
    resultado: valor == null || (!aportes && posicao) ? null : valor + resgates + proventos - aportes };
}

async function consultarTaxas(hoje) {
  const inicio = new Date(hoje + "T12:00:00Z");
  inicio.setUTCFullYear(inicio.getUTCFullYear() - 2);
  const parametros = new URLSearchParams({
    formato: "json", dataInicial: dataCurta(inicio.toISOString().slice(0, 10)), dataFinal: dataCurta(hoje)
  });
  const resposta = await fetch("https://api.bcb.gov.br/dados/serie/bcdata.sgs.12/dados?" + parametros, {
    credentials: "omit", signal: AbortSignal.timeout(8000)
  });
  if (!resposta.ok) throw new Error("CDI indisponível.");
  const dados = await resposta.json();
  return dados.filter(({ data, valor }) => /^\d{2}\/\d{2}\/\d{4}$/.test(data) &&
    valor != null && valor !== "" && Number(valor) >= 0 && Number(valor) <= 1)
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
  let consultando = false;
  let buscandoTaxas = false;
  let carregou = false;
  let revisao = 0;
  let proximaCarga = 0;
  let proximaTaxa = 0;
  let erroCarga = "";
  let ativoEmEdicao, movimentoEmEdicao, mes, hoje;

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

  function editarAtivo(item = {}) {
    ativoEmEdicao = { id: novoId(), registro: "ativo", ...item };
    el("investimento-form").reset();
    el("investimento-editor-titulo").textContent = item.versao ? "Editar aplicação" : "Nova aplicação";
    for (const campo of ["nome", "instituicao", "codigo"]) el("investimento-" + campo).value = item[campo] || "";
    el("investimento-tipo").value = item.tipo || "caixinha";
    el("investimento-cdi").value = item.cdi == null ? "" : item.cdi / 100;
    el("investimento-arquivar").hidden = !item.versao;
    el("investimento-arquivar").textContent = item.arquivado ? "Reativar" : "Arquivar";
    erro("investimento-erro");
    cadastro.showModal();
  }

  function ajustarMovimento() {
    const tipo = el("investimento-mov-tipo").value;
    const posicao = tipo === "posicao";
    el("investimento-mov-unidades-box").hidden = !posicao;
    el("investimento-mov-unidades").disabled = !posicao;
    el("investimento-mov-valor-rotulo").textContent = posicao ? "Valor total da posição (R$)" : "Valor (R$)";
    el("investimento-mov-ajuda").textContent = posicao ?
      "Informe o valor total ao fim dessa data. Ele será a nova referência da aplicação." :
      "Registre o valor efetivo. Esta movimentação é da carteira de investimentos.";
  }

  function editarMovimento(ativo, item = {}) {
    movimentoEmEdicao = { id: novoId(), registro: "movimento", ativo: ativo.id, ...item };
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
    if (salvo) registros.push(salvo);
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
    const cdi = el("investimento-cdi");
    await salvar({
      ...ativoEmEdicao, nome: el("investimento-nome").value.trim(), tipo: el("investimento-tipo").value,
      instituicao: el("investimento-instituicao").value.trim(), codigo: el("investimento-codigo").value.trim(),
      cdi: cdi.value ? Math.round(cdi.valueAsNumber * 100) : null
    });
    cadastro.close();
    mensagem("Aplicação salva.");
  });

  acao("investimento-mov-form", "investimento-mov-erro", async () => {
    const tipo = el("investimento-mov-tipo").value;
    const valor = lerValor(el("investimento-mov-valor").value);
    const unidades = el("investimento-mov-unidades");
    if (valor == null || (tipo !== "posicao" && !valor)) throw new Error("Confira o valor da movimentação.");
    await salvar({
      ...movimentoEmEdicao, tipo, dia: el("investimento-mov-dia").value,
      centavos: valor, unidades: tipo === "posicao" && unidades.value ? Math.round(unidades.valueAsNumber * 1000000) : null,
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
      taxas = await consultarTaxas(hoje);
      proximaTaxa = Date.now() + 3600000;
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
    else notas.push("Registre a posição pelo extrato para refletir o valor atual");
    if (dados.posicao?.unidades != null) notas.push((dados.posicao.unidades / 1000000).toLocaleString("pt-BR", { maximumFractionDigits: 6 }) + " cotas ou ações na posição informada");
    if (dados.coberturaCdi) notas.push("CDI bruto desde a referência " + moeda(dados.juros));
    else if (ativo.cdi && taxas.length && dados.valor != null) notas.push("Informe uma posição mais recente para calcular o CDI");
    card.append(criar("small", "muted investimento-referencia", notas.join(" · ")));
    return card;
  }

  function renderizar(mesEscolhido, dataAtual) {
    mes = mesEscolhido;
    hoje = dataAtual;
    const ativos = registros.filter((item) => item.registro === "ativo");
    const movimentos = registros.filter((item) => item.registro === "movimento");
    if (!consultando && conectado() && Date.now() >= proximaCarga) void carregar();
    if (ativos.some(({ cdi }) => cdi) && !buscandoTaxas && Date.now() >= proximaTaxa) void carregarTaxas();
    novo.disabled = !conectado() || !carregou;
    const referenciaCdi = taxas.at(-1)?.dia;
    status.textContent = erroCarga || (!carregou ? "Carregando aplicações…" :
      referenciaCdi ? "Estimativas com CDI até " + dataCurta(referenciaCdi) :
      buscandoTaxas ? "Consultando histórico do CDI…" :
      ativos.some(({ cdi }) => cdi) ? "Histórico do CDI indisponível no momento." : "");

    const nomes = new Map(ativos.map((item) => [item.id, item]));
    const lista = ativos.filter((item) => filtro.value === "todas" || item.arquivado === (filtro.value === "arquivadas"));
    const posicoes = lista.map((ativo) => [ativo, calcularPosicao(ativo, movimentos, hoje, taxas)]);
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
  el("investimento-mov-tipo").addEventListener("change", ajustarMovimento);
  for (const campo of [filtro, filtroHistorico]) campo.addEventListener("change", () => renderizar(mes, hoje));
  return renderizar;
}
