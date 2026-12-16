import { meios, normalizar } from "./frase.mjs";

export const moeda = (centavos) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(centavos / 100);
export const hoje = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo" }).format(new Date());
export const dataCurta = (dia) => dia.split("-").reverse().join("/");
export const tipos = { entrada: "Entrada", despesa: "Despesa", transferencia: "Transferência entre contas" };
export const categoriaRendimento = "Rendimentos";
export const categoriasBase = ["Alimentação", "Educação", "Lazer", "Moradia", "Renda", categoriaRendimento, "Saúde", "Serviços", "Transporte"];
export const novoId = () => crypto.randomUUID();
export const ordem = (a,b) => b.dia.localeCompare(a.dia) || a.descricao.localeCompare(b.descricao,"pt-BR");
export const naCarteira = (item) => item.meio === "dinheiro" &&
  (!item.banco || normalizar(item.banco.trim()) === "carteira");

export const ehRendimento = (item) => item.revisado && item.tipo === "entrada" && !item.quitacao &&
  item.meio !== "credito" && item.meio !== "dinheiro" && Boolean(item.banco) &&
  normalizar(item.categoria || "").trim() === "rendimentos";

export function destinoRecebimento(item, bancoCadastrado) {
  if (item.tipo !== "entrada" || bancoCadastrado) return item;
  return { ...item, banco: "", meio: "dinheiro" };
}

export function armazenamento(nome, valor) {
  try {
    if (valor !== undefined) localStorage.setItem("meu-caixa-v2:" + nome, JSON.stringify(valor));
    else return JSON.parse(localStorage.getItem("meu-caixa-v2:" + nome));
    return true;
  } catch {
    return valor === undefined ? null : false;
  }
}

export function periodos(mes, deslocamento = 0) {
  const [ano, numero] = mes.split("-").map(Number);
  const inicio = new Date(Date.UTC(ano, numero - 1 + deslocamento, 1)).toISOString().slice(0, 10);
  const fim = new Date(Date.UTC(ano, numero + deslocamento, 0)).toISOString().slice(0, 10);
  return { inicio, fim, mes: inicio.slice(0, 7) };
}

export function mesNome(mes, longo = false) {
  const formato = new Intl.DateTimeFormat("pt-BR", { month: longo ? "long" : "short", year: longo ? "numeric" : "2-digit", timeZone: "UTC" });
  return formato.format(new Date(mes + "-01T12:00:00Z"));
}

export const ehEncargo = (item) => Boolean(item.faturaAlvo && !item.quitacao);

export const tipoNoResultado = (item) => item.estornoDe ? "despesa" : item.tipo;
const valorNoResultado = (item) => item.estornoDe ? -item.centavos : item.centavos;

export const lancamentoFinanceiro = (item) => !item.veiculoId ? item :
  item.diaFinanceiro ? { ...item, dia: item.diaFinanceiro } : null;

export function totais(linhas) {
  const soma = { entrada: 0, despesa: 0, saldo: 0 };
  for (const linha of linhas) {
    if (!linha.revisado || linha.quitacao || linha.tipo === "transferencia") continue;
    soma[tipoNoResultado(linha)] += valorNoResultado(linha);
  }
  soma.saldo = soma.entrada - soma.despesa;
  return soma;
}

export function filtrar(linhas, { inicio, fim, busca = "", ...filtros }) {
  const termo = normalizar(busca.trim());
  return linhas.filter((linha) => linha.revisado && linha.dia >= inicio && linha.dia <= fim &&
    Object.entries(filtros).every(([campo, valor]) => {
      if (!valor) return true;
      return campo === "banco" ? [linha.banco, linha.bancoDestino].filter(Boolean).some((banco) =>
        normalizar(banco).trim().replace(/\s+/g, " ") === normalizar(valor).trim().replace(/\s+/g, " "))
        : (campo === "tipo" ? tipoNoResultado(linha) : (linha[campo] || "(Sem categoria)")) === valor;
    }) &&
    (!termo || normalizar([linha.descricao, linha.banco, linha.bancoDestino, linha.categoria, meios[linha.meio],
      moeda(linha.centavos), String(linha.centavos / 100)].filter(Boolean).join(" ")).includes(termo)));
}

export function agrupar(linhas, campo) {
  const mapa = new Map();
  for (const linha of linhas) {
    if (linha.quitacao || linha.tipo === "transferencia") continue;
    const chave = campo === "mes" ? linha.dia.slice(0, 7) : (linha[campo] || (
      campo === "categoria" ? "(Sem categoria)" : "Sem banco"
    ));
    const grupo = mapa.get(chave) || { chave, entrada: 0, despesa: 0 };
    grupo[tipoNoResultado(linha)] += valorNoResultado(linha);
    mapa.set(chave, grupo);
  }
  return [...mapa.values()].sort((a, b) => campo === "mes"
    ? a.chave.localeCompare(b.chave)
    : (b.entrada + b.despesa) - (a.entrada + a.despesa));
}

export function sugerirCategoria(descricao, linhas) {
  const chave = normalizar(descricao).replace(/[^a-z0-9\s]/g, "").trim();
  if (!chave) return "";
  const exato = linhas.find((item) => item.revisado && item.categoria && normalizar(item.descricao).trim() === chave);
  if (exato) return exato.categoria;
  const regras = [
    [/\b(abastecimento|posto|combustivel|uber|pedagio|estacionamento)\b/, "Transporte"],
    [/\b(mercado|padaria|almoco|jantar|restaurante|lanche|supermercado)\b/, "Alimentação"],
    [/\b(aluguel|condominio|energia|luz|agua)\b/, "Moradia"],
    [/\b(farmacia|medico|consulta|dentista)\b/, "Saúde"],
    [/\b(salario|freela|honorario)\b/, "Renda"]
  ];
  return regras.find(([re]) => re.test(chave))?.[1] || "";
}

export function dataNoMes(mes, dia) {
  const periodo = periodos(mes);
  return mes + "-" + String(Math.min(Number(periodo.fim.slice(-2)), dia)).padStart(2, "0");
}

export function faturaDe(dia, cartao) {
  const mes = dia.slice(0, 7);
  const competencia = periodos(mes, Number(dia.slice(-2)) > cartao.fechamento ? 1 : 0).mes;
  const mesVencimento = periodos(competencia, cartao.vencimento <= cartao.fechamento ? 1 : 0).mes;
  return { competencia, fechamento: dataNoMes(competencia, cartao.fechamento), vencimento: dataNoMes(mesVencimento, cartao.vencimento) };
}

export function faturaComVencimento(mes, cartao) {
  const competencia = periodos(mes, cartao.vencimento <= cartao.fechamento ? -1 : 0).mes;
  return { competencia, fechamento: dataNoMes(competencia, cartao.fechamento), vencimento: dataNoMes(mes, cartao.vencimento) };
}

export function faturaDaCompetencia(competencia, cartao) {
  const mes = periodos(competencia, cartao.vencimento <= cartao.fechamento ? 1 : 0).mes;
  return faturaComVencimento(mes, cartao);
}

export async function parcelasDe(item, parcelas) {
  const base = Math.floor(item.centavos / parcelas);
  const resto = item.centavos % parcelas;
  const dia = Number(item.dia.slice(-2));
  const gerar = async (_, i) => {
    const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(item.id + "/" + (i + 1)));
    const s = [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, "0")).join("");
    const id = [s.slice(0, 8), s.slice(8, 12), "4" + s.slice(13, 16), "a" + s.slice(17, 20), s.slice(20, 32)].join("-");
    return { ...item, id: i ? id : item.id, grupo: item.id, parcela: i + 1, parcelas,
      dia: dataNoMes(periodos(item.dia.slice(0, 7), i).mes, dia), centavos: base + (i < resto ? 1 : 0) };
  };
  return Promise.all(Array.from({ length: parcelas }, gerar));
}

export const descricaoLinha = (linha) => (linha.descricao || linha.frase || "Sem descrição") +
  (linha.parcelas > 1 ? " (" + linha.parcela + "/" + linha.parcelas + ")" : "");
export const detalhesPagamento = (linha) => linha.tipo === "transferencia"
  ? linha.banco + " → " + linha.bancoDestino
  : [meios[linha.meio], linha.banco].filter(Boolean).join(" · ") || "A definir";

export function baixar(nome, conteudo, tipo) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([conteudo], { type: tipo }));
  link.download = nome;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}
