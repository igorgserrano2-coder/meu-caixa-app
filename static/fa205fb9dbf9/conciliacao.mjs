import { contasDisponiveis, chaveBanco, saldoConta } from "./bancos.mjs";
import { lerValor, normalizar } from "./frase.mjs";
import { baixar, dataCurta, moeda } from "./recursos.mjs";

const aliases = {
  data: ["data", "date", "data da transacao", "data do lancamento", "data movimento", "data do movimento", "data contabil", "data da operacao"],
  descricao: ["descricao", "description", "historico", "lancamento", "detalhes", "memo", "descricao da operacao", "historico do lancamento"],
  valor: ["valor", "valor r", "valor da transacao", "amount", "montante"],
  credito: ["credito", "credit", "creditos", "entrada", "valor credito", "credito r"],
  debito: ["debito", "debit", "debitos", "saida", "valor debito", "debito r"],
  referencia: ["identificador", "id", "reference", "documento", "referencia"],
  tipo: ["tipo", "natureza", "credito debito", "c d", "type"]
};

function lerCSV(texto, separador) {
  const registros = [];
  let registro = [];
  let campo = "";
  let entreAspas = false;
  for (let i = 0; i < texto.length; i++) {
    const atual = texto[i];
    if (entreAspas) {
      if (atual === '"' && texto[i + 1] === '"') { campo += '"'; i++; }
      else if (atual === '"') entreAspas = false;
      else campo += atual;
    } else if (atual === '"' && !campo) {
      entreAspas = true;
    } else if (atual === separador) {
      registro.push(campo.trim());
      campo = "";
    } else if (atual === "\r" || atual === "\n") {
      registro.push(campo.trim());
      registros.push(registro);
      registro = [];
      campo = "";
      if (atual === "\r" && texto[i + 1] === "\n") i++;
    } else {
      campo += atual;
    }
  }
  if (entreAspas) return [];
  if (registro.length || campo) registros.push([...registro, campo.trim()]);
  return registros;
}

export function decodificarExtrato(buffer) {
  const [primeiro, segundo] = new Uint8Array(buffer, 0, Math.min(2, buffer.byteLength));
  const marcadoUTF16 = (primeiro === 0xff && segundo === 0xfe) || (primeiro === 0xfe && segundo === 0xff);
  if (marcadoUTF16) {
    try { return new TextDecoder(primeiro === 0xff ? "utf-16le" : "utf-16be", { fatal: true }).decode(buffer); }
    catch { throw new Error("O arquivo está incompleto ou tem uma codificação UTF-16 inválida."); }
  }
  try { return new TextDecoder("utf-8", { fatal: true }).decode(buffer); }
  catch { return new TextDecoder("windows-1252").decode(buffer); }
}

function diaISO(texto) {
  const apos = texto.trim().split(/[ T]/)[0];
  const local = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(apos);
  const dia = local ? local[3] + "-" + local[2].padStart(2, "0") + "-" + local[1].padStart(2, "0") : apos;
  const tempo = Date.parse(dia + "T00:00:00Z");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dia) || !Number.isFinite(tempo)) return "";
  return new Date(tempo).toISOString().slice(0, 10) === dia ? dia : "";
}

export function lerValorExtrato(texto) {
  let valor = texto.replace(/[\s\u00a0]/g, "").replace(/^R\$/i, "").replace("−", "-");
  const sinal = /^-/.test(valor) || /-$/.test(valor) || /^\(.*\)$/.test(valor) ? -1 : 1;
  valor = valor.replace(/^[-+]|[-+]$/g, "").replace(/^\((.*)\)$/, "$1").replace(/^R\$/i, "");
  if (/^\d{1,3}(,\d{3})+\.\d{1,2}$/.test(valor)) valor = valor.replaceAll(",", "");
  const centavos = lerValor(valor);
  return centavos === null ? null : sinal * centavos;
}

function valorDaLinha(linha, colunas) {
  if (colunas.valor >= 0) return lerValorExtrato(linha[colunas.valor] || "");
  const campoCredito = linha[colunas.credito] || "";
  const campoDebito = linha[colunas.debito] || "";
  const credito = campoCredito ? lerValorExtrato(campoCredito) : 0;
  const debito = campoDebito ? lerValorExtrato(campoDebito) : 0;
  if (credito === null || debito === null || credito < 0 || (credito && debito)) return null;
  return credito || -Math.abs(debito);
}

export function extratoCSV(texto) {
  const dados = texto.replace(/^\ufeff/, "");
  for (const separador of [";", ",", "\t"]) {
    const registros = lerCSV(dados, separador);
    for (const [indice, registro] of registros.slice(0, 12).entries()) {
      const titulos = registro.map((campo) => normalizar(campo).replace(/[^a-z0-9]+/g, " ").trim());
      const colunas = Object.fromEntries(Object.entries(aliases).map(([chave, opcoes]) =>
        [chave, titulos.findIndex((titulo) => opcoes.includes(titulo))]));
      if (colunas.data < 0 || colunas.descricao < 0 ||
          (colunas.valor < 0 && (colunas.credito < 0 || colunas.debito < 0))) continue;

      let ignorados = 0;
      const itens = [];
      for (const linha of registros.slice(indice + 1)) {
        if (!linha.some(Boolean)) continue;
        const dia = diaISO(linha[colunas.data] || "");
        const descricao = (linha[colunas.descricao] || "").replace(/\s+/g, " ").trim();
        const bruto = valorDaLinha(linha, colunas);
        const tipo = normalizar(linha[colunas.tipo] || "");
        const ehCredito = ["c", "credito", "entrada", "credit"].includes(tipo);
        const ehDebito = ["d", "debito", "despesa", "saida", "debit"].includes(tipo);
        const ehResumo = /^(saldo(?: |$)|transferencia entre contas)/.test(tipo);
        if (!dia || !descricao || !bruto || ehResumo || (ehCredito && bruto < 0) ||
            (colunas.valor < 0 && ehDebito && bruto > 0)) {
          ignorados++;
          continue;
        }
        const centavos = ehDebito ? -Math.abs(bruto) : bruto;
        itens.push({ dia, descricao: descricao.slice(0, 160), valor: centavos, referencia: linha[colunas.referencia] || "" });
      }
      if (!itens.length) throw new Error("O extrato não contém lançamentos com data, descrição e valor válidos.");
      if (itens.length > 1000) throw new Error("Escolha um extrato com até 1.000 lançamentos por arquivo.");
      return { itens, ignorados };
    }
  }
  throw new Error("O CSV precisa de Data e Descrição, com Valor com sinal ou colunas separadas de Crédito e Débito.");
}

function campoOFX(bloco, nome) {
  const texto = new RegExp("<" + nome + ">\\s*([^<\\r\\n]*)", "i").exec(bloco)?.[1] || "";
  const entidades = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
  return texto.trim().replace(/&(amp|lt|gt|quot|apos);/g, (_, chave) => entidades[chave]);
}

function dataOFX(valor) {
  const data = /^(\d{4})(\d{2})(\d{2})/.exec(valor);
  return data ? diaISO(data.slice(1).join("-")) : "";
}

export function extratoOFX(texto) {
  const extratos = [...texto.matchAll(/<STMTRS>([\s\S]*?)<\/STMTRS>/gi)];
  if (extratos.length !== 1 || /<CCSTMTRS>/i.test(texto)) {
    throw new Error("Escolha um OFX de uma única conta bancária. Extratos de cartão precisam de um fluxo separado.");
  }
  const extrato = extratos[0][1];
  const moedaArquivo = campoOFX(extrato, "CURDEF").toUpperCase();
  if (moedaArquivo && moedaArquivo !== "BRL") throw new Error("Escolha um extrato em reais.");
  let ignorados = 0;
  const itens = [];
  for (const [, movimento] of extrato.matchAll(/<STMTTRN>([\s\S]*?)<\/STMTTRN>/gi)) {
    const dia = dataOFX(campoOFX(movimento, "DTPOSTED"));
    const valor = lerValorExtrato(campoOFX(movimento, "TRNAMT"));
    const descricao = campoOFX(movimento, "NAME") || campoOFX(movimento, "MEMO") || campoOFX(movimento, "TRNTYPE");
    if (!dia || !valor || !descricao) { ignorados++; continue; }
    itens.push({ dia, descricao: descricao.slice(0, 160), valor, referencia: campoOFX(movimento, "FITID") });
  }
  if (!itens.length) throw new Error("O OFX não contém lançamentos válidos.");
  if (itens.length > 1000) throw new Error("Escolha um extrato com até 1.000 lançamentos por arquivo.");
  const blocoSaldo = /<LEDGERBAL>([\s\S]*?)<\/LEDGERBAL>/i.exec(extrato)?.[1] || "";
  const diaSaldo = dataOFX(campoOFX(blocoSaldo, "DTASOF"));
  const valorSaldo = lerValorExtrato(campoOFX(blocoSaldo, "BALAMT"));
  return { itens, ignorados, saldo: diaSaldo && valorSaldo !== null ? { dia: diaSaldo, centavos: valorSaldo } : null };
}

async function idDoExtrato(chave) {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(chave));
  const bytes = new Uint8Array(hash, 0, 16);
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes, (n) => n.toString(16).padStart(2, "0")).join("");
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join("-");
}

export async function selecionarExtrato(itens, banco, linhas) {
  const chave = chaveBanco(banco);
  const ids = new Set(linhas.map((item) => item.id));
  const coincidencias = new Set();
  for (const item of linhas) {
    if (item.meio === "credito" && !item.quitacao) continue;
    if (chaveBanco(item.banco) === chave) {
      coincidencias.add(item.dia + ":" + (item.tipo === "entrada" ? item.centavos : -item.centavos));
    }
    if (item.tipo === "transferencia" && chaveBanco(item.bancoDestino) === chave) {
      coincidencias.add(item.dia + ":" + item.centavos);
    }
  }
  const ocorrencias = new Map();
  return Promise.all(itens.map(async ({ dia, descricao, valor, referencia }) => {
    const base = JSON.stringify([chave, dia, valor, referencia || normalizar(descricao)]);
    const ordem = ocorrencias.get(base) || 0;
    ocorrencias.set(base, ordem + 1);
    const id = await idDoExtrato(JSON.stringify([base, ordem]));
    const tipo = valor > 0 ? "entrada" : "despesa";
    return {
      lancamento: { id, dia, descricao, tipo, banco, centavos: Math.abs(valor), meio: "", frase: "", revisado: false },
      existente: ids.has(id),
      possivel: coincidencias.has(dia + ":" + valor) || ordem > 0
    };
  }));
}

export function montarConciliacao({ el, criar, preencher, estado, fila, api, atualizar, conectado }) {
  const banco = el("extrato-banco");
  const arquivo = el("extrato-arquivo");
  const status = el("extrato-status");
  const lista = el("extrato-linhas");
  const enviar = el("extrato-importar");
  let candidatos = [];
  let ocupado = false;

  function selecionarBanco() {
    const opcoes = contasDisponiveis(estado().config).filter((conta) => !conta.arquivado);
    const anterior = banco.value;
    preencher(banco, opcoes.map(({ banco }) => [banco, banco]), "Selecione");
    if (anterior && !banco.value && !ocupado) limparPrevia();
  }

  function limparPrevia() {
    candidatos = [];
    lista.replaceChildren();
    status.textContent = "";
    el("extrato-previa").hidden = true;
    el("extrato-comparacao").textContent = "";
  }

  banco.addEventListener("change", limparPrevia);
  arquivo.addEventListener("change", limparPrevia);
  lista.addEventListener("change", () => {
    enviar.disabled = !lista.querySelector("input:checked");
  });

  async function executar(acao) {
    if (ocupado) return;
    ocupado = true;
    for (const campo of [banco, arquivo, el("extrato-ler"), enviar]) campo.disabled = true;
    try { await acao(); }
    catch (erro) { status.textContent = erro.message; }
    finally {
      ocupado = false;
      for (const campo of [banco, arquivo, el("extrato-ler")]) campo.disabled = false;
      enviar.disabled = !lista.querySelector("input:checked");
    }
  }

  el("extrato-form").addEventListener("submit", (evento) => {
    evento.preventDefault();
    executar(async () => {
      limparPrevia();
      const csv = arquivo.files[0];
      if (!csv || csv.size > 1048576) throw new Error("Escolha um CSV ou OFX de até 1 MB.");
      const texto = decodificarExtrato(await csv.arrayBuffer());
      const { itens, ignorados, saldo } = /<OFX\s*>/i.test(texto) ? extratoOFX(texto) : extratoCSV(texto);
      candidatos = await selecionarExtrato(itens, banco.value, estado().lancamentos.concat(fila().map(({ linha }) => linha)));
      const linhas = candidatos.map(({ lancamento, existente, possivel }, indice) => {
        const item = criar("li");
        const rotulo = criar("label", "extrato-linha");
        const campo = criar("input", "form-check-input");
        campo.type = "checkbox";
        campo.value = String(indice);
        campo.disabled = existente;
        campo.checked = !existente && !possivel;
        const detalhe = criar("span", "extrato-item");
        detalhe.append(criar("strong", "", lancamento.descricao),
          criar("small", "muted", dataCurta(lancamento.dia) + (existente ? " · Já importado" : possivel ? " · Possível duplicata" : "")));
        const positivo = lancamento.tipo === "entrada";
        rotulo.append(campo, detalhe, criar("strong", positivo ? "value-in" : "value-out",
          moeda(positivo ? lancamento.centavos : -lancamento.centavos)));
        item.append(rotulo);
        return item;
      });
      lista.replaceChildren(...linhas);
      el("extrato-data").value = saldo?.dia || itens.map(({ dia }) => dia).sort().at(-1);
      el("extrato-saldo").value = saldo ? (saldo.centavos / 100).toFixed(2).replace(".", ",") : "";
      el("extrato-previa").hidden = false;
      const lidos = itens.length + (itens.length === 1 ? " lançamento lido" : " lançamentos lidos");
      const descartados = ignorados + (ignorados === 1 ? " linha ignorada" : " linhas ignoradas");
      status.textContent = lidos + (ignorados ? " · " + descartados + " por dados inválidos, valores conflitantes ou falta de movimentação." : ".");
    });
  });

  el("extrato-modelo").addEventListener("click", () =>
    baixar("modelo-extrato-meu-caixa.csv", "\ufeffData;Descrição;Valor;Identificador\r\n",
      "text/csv;charset=utf-8"));

  enviar.addEventListener("click", () => executar(async () => {
    if (!conectado()) throw new Error("Conecte à planilha para enviar os lançamentos.");
    if (!banco.value || candidatos[0]?.lancamento.banco !== banco.value) {
      throw new Error("Selecione um banco ativo e confira o arquivo novamente.");
    }
    const selecionados = [...lista.querySelectorAll("input:checked")];
    let total = 0;
    for (let i = 0; i < selecionados.length; i += 100) {
      const grupo = selecionados.slice(i, i + 100);
      status.textContent = "Enviando lançamentos para Revisão…";
      const { inseridos } = await api("lote", "POST", { linhas: grupo.map((campo) => candidatos[Number(campo.value)].lancamento) });
      total += inseridos;
      for (const campo of grupo) {
        campo.checked = false;
        campo.disabled = true;
        const statusLinha = campo.closest("label").querySelector("small");
        statusLinha.textContent = statusLinha.textContent.split(" · ")[0] + " · Já importado";
      }
    }
    status.textContent = total + (total === 1 ? " lançamento enviado para Revisão." : " lançamentos enviados para Revisão.");
    await atualizar();
  }));

  el("extrato-comparar").addEventListener("click", () => {
    const resultado = el("extrato-comparacao");
    const dia = el("extrato-data").value;
    const informado = lerValorExtrato(el("extrato-saldo").value);
    const conta = contasDisponiveis(estado().config).find((item) => item.banco === banco.value);
    if (!dia || informado === null || !conta || !conectado()) {
      resultado.textContent = "Informe o saldo e a data do extrato com a planilha conectada.";
      return;
    }
    const registrado = saldoConta(conta, estado().lancamentos, dia);
    if (registrado === null) {
      resultado.textContent = "O Meu Caixa ainda não tem saldo registrado para esta conta nessa data.";
      return;
    }
    const diferenca = informado - registrado;
    resultado.textContent = "Meu Caixa " + moeda(registrado) + " · Extrato " + moeda(informado) +
      " · " + (diferenca ? "Diferença " + moeda(diferenca) : "Saldos conferem") + ".";
  });

  return { selecionarBanco };
}
