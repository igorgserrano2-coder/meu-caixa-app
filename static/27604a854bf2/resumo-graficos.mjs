import { meios } from "./frase.mjs";
import { cartoesDoBanco, chaveBanco, posicaoCaixa, posicaoCartao } from "./bancos.mjs";
import { ocorrenciasContasFuturas } from "./contas-futuras.mjs";
import { agrupar, dataCurta, moeda, periodos } from "./recursos.mjs";

const passoDia = 86400000;
const tempo = (dia) => Date.parse(dia + "T00:00:00Z");
const dataISO = (valor) => new Date(valor).toISOString().slice(0, 10);
const fimDosProximos30Dias = (atual) => dataISO(tempo(atual) + 29 * passoDia);
const cores = ["#347fb7", "#b767d0", "#29806d", "#d17a3b", "#8a7537", "#c75c77", "#6776a7"];
const percentual = new Intl.NumberFormat("pt-BR", { style: "percent", maximumFractionDigits: 1 });

export function proximosVencimentos(contas, lancamentos, agendadas, atual, banco = "", fim = fimDosProximos30Dias(atual)) {
  const mesmoBanco = (nome) => !banco || chaveBanco(nome) === chaveBanco(banco);
  const cartoes = contas.filter((conta) => mesmoBanco(conta.banco)).flatMap(cartoesDoBanco).flatMap((conta) =>
    posicaoCartao(conta, lancamentos, atual).faturas.filter((item) => item.aberto > 0).map((item) =>
      ({ data: item.vencimento, competencia: item.competencia, banco: conta.banco, cartaoId: conta.cartaoId,
        titulo: [conta.banco, conta.nomeCartao].filter(Boolean).join(" · "), tipo: "Fatura", valor: item.aberto })));
  const meses = new Set([atual.slice(0, 7), periodos(atual.slice(0, 7), 1).mes, fim.slice(0, 7)]);
  const contasDoPeriodo = agendadas.filter((item) => mesmoBanco(item.banco));
  const boletos = [...meses].flatMap((mes) => ocorrenciasContasFuturas(contasDoPeriodo, lancamentos, mes))
    .filter((item) => !item.pago)
    .map(({ conta, vencimento }) =>
      ({ data: vencimento, banco: conta.banco, titulo: conta.descricao, tipo: conta.meio === "boleto" ? "Boleto" : "Conta", valor: conta.centavos }));
  return [...cartoes, ...boletos].filter(({ data }) => data >= atual && data <= fim)
    .sort((a, b) => a.data.localeCompare(b.data) || a.titulo.localeCompare(b.titulo, "pt-BR"));
}

export function renderizarPainelResumo({ el, criar, contas, estado, atual, banco, conectado, abrir }) {
  const agenda = el("resumo-vencimentos");
  const fimDoMes = periodos(atual.slice(0, 7)).fim;
  const fimDaAgenda = fimDosProximos30Dias(atual);
  const fim = fimDoMes > fimDaAgenda ? fimDoMes : fimDaAgenda;
  const todos = conectado ? proximosVencimentos(contas, estado.lancamentos, estado.contasFuturas, atual, banco, fim) : [];
  const nesteMes = todos.filter(({ data }) => data <= fimDoMes);
  const vencimentos = todos.filter(({ data }) => data <= fimDaAgenda);
  const total = nesteMes.reduce((soma, item) => soma + item.valor, 0);
  el("resumo-valor-vencimentos").textContent = conectado ? moeda(total) : "—";
  el("resumo-contagem-vencimentos").textContent = conectado
    ? nesteMes.length + (nesteMes.length === 1 ? " compromisso" : " compromissos") : "";
  const assinaturaAgenda = JSON.stringify([conectado, vencimentos]);
  if (agenda.dataset.dados !== assinaturaAgenda) {
    agenda.dataset.dados = assinaturaAgenda;
    agenda.replaceChildren(...(vencimentos.length ? vencimentos.slice(0, 5).map((item) => {
      const linha = criar("li");
      const botao = criar("button", "resumo-lista-linha");
      botao.type = "button";
      const data = criar("time", "resumo-dia", dataCurta(item.data).slice(0, 5));
      data.dateTime = item.data;
      const texto = criar("span", "resumo-lista-nome");
      texto.append(criar("strong", "", item.titulo), criar("small", "muted", item.tipo));
      botao.append(data, texto, criar("strong", "resumo-lista-valor", moeda(item.valor)));
      botao.addEventListener("click", () => abrir(item.data, item.banco, item.tipo !== "Fatura"));
      linha.append(botao);
      return linha;
    }) : [criar("li", "resumo-lista-vazia muted", conectado ? "Nenhum vencimento neste intervalo." : "Aguardando os dados da planilha.")]));
  }
  const painel = el("resumo-saldos");
  const { saldos, total: totalSaldos } = conectado
    ? posicaoCaixa(contas, estado.lancamentos, atual, banco) : { saldos: [], total: null };
  const assinaturaSaldos = JSON.stringify(saldos);
  if (painel.dataset.dados === assinaturaSaldos) return;
  painel.dataset.dados = assinaturaSaldos;
  const totalContas = el("resumo-total-saldos");
  totalContas.textContent = totalSaldos === null ? "—" : moeda(totalSaldos);
  totalContas.classList.toggle("value-out", totalSaldos < 0);
  painel.replaceChildren(...(saldos.length ? saldos.map(({ nome, valor }) => {
    const linha = criar("li", "resumo-lista-linha");
    linha.append(criar("span", "", nome), criar("strong", valor < 0 ? "value-out" : "", valor === null ? "—" : moeda(valor)));
    return linha;
  }) : [criar("li", "resumo-lista-vazia muted", "Aguardando os dados da planilha.")]));
}

export function filtrosResumo(el, mes, atual) {
  const modo = el("resumo-periodo").value;
  let { inicio, fim } = periodos(mes);
  if (modo === "custom") {
    inicio = el("resumo-inicio").value;
    fim = el("resumo-fim").value;
  } else if (modo !== "mes") {
    inicio = dataISO(tempo(atual) - (Number(modo) - 1) * passoDia);
    fim = atual;
  }
  const campos = Object.fromEntries(["tipo", "banco", "meio", "categoria"].map((campo) =>
    [campo, el("resumo-" + campo).value]));
  return { modo, inicio, fim, campos, validos: Boolean(inicio && fim && inicio <= fim),
    fluxo: Boolean(campos.tipo || campos.meio || campos.categoria) };
}

export function faixaMensal({ modo, inicio, fim, validos }, mes) {
  if (!validos) return [];
  if (modo === "mes") return Array.from({ length: 6 }, (_, i) => periodos(mes, i - 5));
  const ate = fim.slice(0, 7);
  return Array.from({ length: 12 }, (_, i) => periodos(ate, i - 11)).filter((item) => item.fim >= inicio)
    .map((item) => ({ ...item, inicio: item.inicio < inicio ? inicio : item.inicio, fim: item.fim > fim ? fim : item.fim }));
}

export function distribuir(linhas, campo, tipo) {
  const grupos = agrupar(linhas.filter((item) => item.tipo === tipo), campo);
  const maiores = grupos.slice(0, 6).map((item) => ({ chave: item.chave, nome: campo === "meio" ? meios[item.chave] || "Sem pagamento" : item.chave,
    valor: item[tipo] })).filter(({ valor }) => valor > 0);
  const outros = grupos.slice(6).reduce((soma, item) => soma + item[tipo], 0);
  if (outros) maiores.push({ chave: "", nome: "Demais grupos", valor: outros });
  return maiores;
}

export function renderizarComposicao({ el, criar, linhas, filtros, revelar, abrir }) {
  const campo = el("grafico-grupo").value;
  const forma = el("grafico-forma").value;
  for (const [id, tipo, titulo] of [["grafico-gastos", "despesa", "Total de despesas"], ["grafico-entradas", "entrada", "Total de entradas"]]) {
    const lista = distribuir(linhas, campo, tipo);
    const painel = el(id);
    const assinatura = JSON.stringify([filtros, campo, forma, lista]);
    if (painel.dataset.dados === assinatura) continue;
    painel.dataset.dados = assinatura;
    const total = lista.reduce((soma, { valor }) => soma + valor, 0);
    if (!total) {
      painel.replaceChildren(criar("p", "muted", tipo === "entrada" ? "Nenhuma entrada nestes filtros." : "Nenhuma despesa nestes filtros."));
      continue;
    }
    const legenda = criar("ul", "composicao-legenda");
    let inicio = 0;
    const fatias = lista.map(({ chave, nome, valor }, i) => {
      const cor = cores[i];
      const proporcao = valor / total;
      const fim = inicio + proporcao * 100;
      const fatia = cor + " " + inicio + "% " + Math.min(fim, 100) + "%";
      inicio = fim;
      const linha = criar("li");
      const podeAbrir = Boolean(chave && chave !== "Sem banco");
      const rotulo = criar(podeAbrir ? "button" : "span", "composicao-item");
      if (podeAbrir) {
        rotulo.type = "button";
        rotulo.addEventListener("click", () => abrir(filtros, { tipo, [campo]: chave }));
      }
      const ponto = criar("span", "composicao-cor");
      ponto.style.backgroundColor = cor;
      rotulo.append(ponto, criar("span", "", nome), criar("strong", "", moeda(valor)),
        criar("small", "muted", percentual.format(proporcao)));
      linha.append(rotulo);
      if (forma === "barras") {
        const barra = criar("span", "gasto-barra");
        const preenchida = criar("span");
        preenchida.style.width = proporcao * 100 + "%";
        preenchida.style.backgroundColor = cor;
        barra.append(preenchida);
        linha.append(barra);
      }
      legenda.append(linha);
      return fatia;
    });
    if (forma === "barras") painel.replaceChildren(criar("p", "composicao-total", titulo + " · " + moeda(total)), legenda);
    else {
      const grafico = criar("div", "composicao-circulo " + forma);
      grafico.style.backgroundImage = "conic-gradient(" + fatias.join(",") + ")";
      const centro = criar("div", "composicao-centro");
      centro.append(criar("small", "", titulo), criar("strong", "", moeda(total)));
      grafico.setAttribute("role", "img");
      grafico.setAttribute("aria-label", titulo + " " + moeda(total) + ". Consulte a legenda para ver os valores de cada grupo.");
      if (forma === "rosca") {
        grafico.append(centro);
        painel.replaceChildren(grafico, legenda);
      } else {
        painel.replaceChildren(grafico, criar("p", "composicao-total", titulo + " · " + moeda(total)), legenda);
      }
    }
    revelar(painel);
  }
}

export function renderizarFluxo({ painel, criar, soma, filtros, conectado, revelar }) {
  const { entrada, despesa, saldo } = soma;
  const assinatura = JSON.stringify([conectado, filtros, soma]);
  if (painel.dataset.dados === assinatura) return;
  painel.dataset.dados = assinatura;
  if (!filtros.validos || !conectado) {
    painel.replaceChildren(criar("p", "muted", conectado ? "Selecione um período válido." : "Aguardando os dados da planilha."));
    return;
  }

  const resultado = criar("div", "fluxo-resultado");
  const classeSaldo = saldo > 0 ? "value-in" : saldo < 0 ? "value-out" : "";
  resultado.append(criar("strong", classeSaldo, moeda(saldo)),
    criar("span", "fluxo-situacao", saldo > 0 ? "Entradas superaram as despesas" : saldo < 0 ? "Despesas superaram as entradas" : "Entradas e despesas iguais"));

  const comparacao = criar("dl", "fluxo-comparacao");
  const max = Math.max(entrada, despesa, 1);
  for (const [tipo, rotulo, valor] of [["entrada", "Entradas", entrada], ["despesa", "Despesas", despesa]]) {
    const item = criar("div", "fluxo-coluna");
    const pista = criar("span", "fluxo-pista");
    const barra = criar("span", "barra " + tipo);
    barra.style.height = (valor / max * 100) + "%";
    pista.setAttribute("aria-hidden", "true");
    pista.append(barra);
    const valorExibido = criar("dd", "fluxo-valor");
    valorExibido.append(pista, criar("strong", "", moeda(valor)));
    item.append(criar("dt", "", rotulo), valorExibido);
    comparacao.append(item);
  }
  painel.replaceChildren(resultado, comparacao);
  if (!entrada && !despesa) painel.append(criar("p", "muted fluxo-vazio", "Nenhuma movimentação confirmada neste período."));
  revelar(painel);
}
