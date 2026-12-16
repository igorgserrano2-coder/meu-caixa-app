import { meios } from "./frase.mjs";
import { moeda, dataCurta, tipos, totais, descricaoLinha, detalhesPagamento, baixar } from "./recursos.mjs";

function textoCSV(valor) {
  const texto = String(valor);
  return '"' + (/^\s*[=+\-@\t\r]/.test(texto) ? "'" : "") + texto.replace(/"/g, '""') + '"';
}

export function baixarTabelaCSV(arquivo, tabela) {
  baixar(arquivo, "\ufeff" + tabela.map((linha) => linha.map(textoCSV).join(";")).join("\r\n"),
    "text/csv;charset=utf-8");
}

export function baixarCSV(linhas, caixa) {
  const tabela = [["Data", "Descrição", "Tipo", "Pagamento", "Banco", "Categoria", "Valor (R$)", "Observação", "Banco de destino"]];
  if (caixa?.total != null) tabela.push([caixa.data, "Saldo disponível", "", "", "", "", (caixa.total / 100).toFixed(2).replace(".", ","),
    "Soma dos saldos das contas selecionadas e da carteira quando incluída", ""]);
  for (const item of linhas) tabela.push([item.dia, descricaoLinha(item), tipos[item.tipo],
    meios[item.meio] || "", item.banco, item.categoria || "",
    (item.centavos / 100).toFixed(2).replace(".", ","), observacao(item), item.bancoDestino || ""]);
  baixarTabelaCSV("meu-caixa.csv", tabela);
}

function observacao(item) {
  if (item.tipo === "transferencia") return "Transferência fora das receitas e despesas";
  return item.quitacao ? "Pagamento de fatura fora dos totais" : "";
}

function campos(item) {
  return [dataCurta(item.dia), descricaoLinha(item), tipos[item.tipo], detalhesPagamento(item),
    item.categoria || "—", moeda(item.centavos), observacao(item)];
}

function textoTotais(linhas, caixa) {
  const valores = totais(linhas);
  return "Entradas " + moeda(valores.entrada) + "   •   Despesas " + moeda(valores.despesa) +
    "   •   Resultado " + moeda(valores.saldo) + (caixa?.total == null ? "" :
      "   •   Saldo disponível em " + dataCurta(caixa.data) + " " + moeda(caixa.total));
}

export function imprimir(linhas, contexto, area, caixa) {
  const registros = linhas.map(campos);
  const temObservacoes = registros.some((linha) => linha[6]);
  const colunas = ["Data", "Descrição", "Tipo", "Pagamento", "Categoria", "Valor"];
  if (temObservacoes) colunas.push("Observação");
  imprimirTabela(area, {
    titulo: "Meu Caixa · Relatório", contexto, resumo: textoTotais(linhas, caixa),
    colunas, registros,
    larguras: temObservacoes ? [11, 24, 9, 15, 10, 17, 14] : [11, 34, 9, 16, 13, 17],
    colunasDeValor: [5], colunaData: 0
  });
}

function imprimirTabela(area, { titulo, contexto, resumo, colunas, registros, larguras, colunasDeValor, colunaData }) {
  area.replaceChildren();
  const adicionar = (tag, pai, texto) => {
    const novo = document.createElement(tag);
    novo.textContent = texto;
    pai.append(novo);
    return novo;
  };
  adicionar("h1", area, titulo);
  adicionar("p", area, contexto);
  adicionar("p", area, resumo);
  const tabela = adicionar("table", area, "");
  const grupo = adicionar("colgroup", tabela, "");
  for (const largura of larguras) adicionar("col", grupo, "").style.width = largura + "%";
  function celula(tag, linha, valor, indice) {
    const elemento = adicionar(tag, linha, valor);
    if (tag === "th") elemento.scope = "col";
    if (colunasDeValor.includes(indice)) elemento.className = "impressao-valor";
    else if (indice === colunaData) elemento.className = "impressao-data";
  }
  const header = tabela.createTHead().insertRow();
  colunas.forEach((coluna, i) => celula("th", header, coluna, i));
  const corpo = tabela.createTBody();
  for (const registro of registros) {
    const linha = corpo.insertRow();
    colunas.forEach((_, i) => celula("td", linha, registro[i], i));
  }
  area.hidden = false;
  document.body.classList.add("imprimindo");
  window.addEventListener("afterprint", () => {
    document.body.classList.remove("imprimindo");
    area.hidden = true;
  }, { once: true });
  window.print();
}

export async function baixarPDF(linhas, contexto, caixa) {
  const registros = linhas.map((item) => {
    const valores = campos(item).slice(0, 6);
    if (item.quitacao) valores[1] += " (fatura fora dos totais)";
    return valores;
  });
  await baixarTabelaPDF({
    titulo: "Meu Caixa · Relatório", contexto, resumo: textoTotais(linhas, caixa),
    arquivo: "relatorio-meu-caixa.pdf", colunas: ["Data", "Descrição", "Tipo", "Pagamento", "Categoria", "Valor"],
    larguras: [23, 43, 18, 43, 25, 26], registros
  });
}

async function baixarTabelaPDF({ titulo, contexto, resumo, arquivo, colunas, larguras, registros }) {
  const { jsPDF } = await import("https://cdn.jsdelivr.net/npm/jspdf@4.2.1/+esm");
  const pdf = new jsPDF({ unit: "mm", format: "a4" });
  let y;
  function linhaTopo() {
    pdf.setFont("helvetica", "bold").setFontSize(17).setTextColor(20, 44, 42);
    pdf.text(titulo, 15, 17);
    pdf.setFont("helvetica", "normal").setFontSize(9).setTextColor(42, 63, 72);
    const metadados = pdf.splitTextToSize(contexto, 180);
    pdf.text(metadados, 15, 25);
    y = 25 + 4 * metadados.length + 3;
    const linhasResumo = pdf.splitTextToSize(resumo.replaceAll("•", "|"), 180);
    pdf.text(linhasResumo, 15, y);
    y += 4 * linhasResumo.length + 4;
    pdf.setFillColor(228, 242, 239).rect(15, y - 4, 180, 7, "F");
    pdf.setFont("helvetica", "bold");
    let x = 16;
    colunas.forEach((coluna, i) => { pdf.text(coluna, x, y); x += larguras[i]; });
    y += 8;
    pdf.setFont("helvetica", "normal");
  }
  linhaTopo();
  for (const valores of registros) {
    const caixinhas = valores.map((valor, i) => pdf.splitTextToSize(String(valor).replaceAll("\u00a0", " ").replaceAll("—", "-"), larguras[i] - 2));
    const altura = Math.max(...caixinhas.map((texto) => texto.length)) * 4 + 2;
    if (y + altura > 282) { pdf.addPage(); linhaTopo(); }
    let x = 16;
    for (let i = 0; i < larguras.length; i++) {
      pdf.text(caixinhas[i], x, y);
      x += larguras[i];
    }
    pdf.setDrawColor(225, 232, 233).line(15, y + altura - 4, 195, y + altura - 4);
    y += altura;
  }
  pdf.save(arquivo);
}

const colunasFaturas = ["Banco", "Vencimento", "Situação", "Total", "Pago", "A pagar"];

function registrosFaturas(linhas, valor = moeda) {
  return linhas.map((item) => [[item.conta.banco, item.conta.nomeCartao].filter(Boolean).join(" · "), dataCurta(item.vencimento), item.situacao,
    valor(item.total), valor(item.pago), valor(item.aberto)]);
}

function tabelaFaturas({ linhas, totais, contexto }) {
  return {
    titulo: "Meu Caixa · Relatório de faturas", colunas: colunasFaturas, registros: registrosFaturas(linhas), contexto,
    resumo: "A pagar " + moeda(totais.aberto) + "   •   Já pago " + moeda(totais.pago) + "   •   Total " + moeda(totais.total)
  };
}

export function baixarFaturasCSV({ mes, linhas, totais }) {
  const valor = (centavos) => (centavos / 100).toFixed(2).replace(".", ",");
  baixarTabelaCSV("faturas-" + mes + ".csv", [
    colunasFaturas, ...registrosFaturas(linhas, valor),
    ["Total do filtro", "", "", valor(totais.total), valor(totais.pago), valor(totais.aberto)]
  ]);
}

export function imprimirFaturas(dados, area) {
  imprimirTabela(area, { ...tabelaFaturas(dados), larguras: [25, 11, 13, 17, 17, 17], colunasDeValor: [3, 4, 5], colunaData: 1 });
}

export function baixarFaturasPDF(dados) {
  return baixarTabelaPDF({ ...tabelaFaturas(dados), larguras: [42, 25, 29, 27, 26, 30], arquivo: "faturas-" + dados.mes + ".pdf" });
}
