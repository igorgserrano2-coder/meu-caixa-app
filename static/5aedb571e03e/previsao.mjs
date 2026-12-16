import { cartoesDoBanco, chaveBanco, identificarMovimentoSemConta, posicaoCaixa, posicoesCredito } from "./bancos.mjs";
import { baixar, dataCurta, dataNoMes, faturaDe, moeda, naCarteira, periodos } from "./recursos.mjs";
import { proximosVencimentos } from "./resumo-graficos.mjs";

const diaMs = 86400000;
const instante = (dia) => Date.parse(dia + "T00:00:00Z");
const deslocar = (dia, dias) => new Date(instante(dia) + dias * diaMs).toISOString().slice(0, 10);
const arredondarPercentual = (parte, total) => Math.round(100 * parte / total);

export function projetarSaldo({ contas, lancamentos, futuras, recorrencias, hoje, banco = "", dias = 30, cenario = 0 }) {
  const caixa = posicaoCaixa(contas, lancamentos, hoje, banco);
  const base = caixa.total ?? 0;
  const mesmoBanco = (nome) => !banco || chaveBanco(nome) === chaveBanco(banco);
  const fim = deslocar(hoje, dias - 1);
  const bancosComSaldo = new Set(caixa.saldos.filter((item) => item.valor !== null).map((item) => chaveBanco(item.nome)));
  const semConta = identificarMovimentoSemConta(contas);
  const emCaixa = (item) => bancosComSaldo.has(chaveBanco(item.banco)) ||
    (bancosComSaldo.has("carteira") && naCarteira(item)) || (!banco && semConta(item));
  const confirmados = lancamentos.filter((item) => item.revisado);
  const quitacoesNoFuturo = confirmados.filter((item) => item.quitacao && item.dia > hoje && item.dia <= fim && mesmoBanco(item.banco));
  const lancamentosAgenda = confirmados.filter((item) => !quitacoesNoFuturo.includes(item));
  const vencimentos = proximosVencimentos(contas, lancamentosAgenda, futuras, hoje, banco).filter((item) => item.data <= fim);
  for (const item of [...quitacoesNoFuturo].sort((a, b) => a.dia.localeCompare(b.dia))) {
    const bancoDoPagamento = contas.find((b) => chaveBanco(b.banco) === chaveBanco(item.banco));
    const conta = cartoesDoBanco(bancoDoPagamento).find((cartao) => cartao.cartaoId === (item.cartaoId || ""));
    if (!conta || item.faturaAlvo === "abertura") continue;
    const competencia = faturaDe(item.dia, conta).competencia;
    let restante = item.centavos;
    for (const fatura of vencimentos) {
      if (!restante || fatura.tipo !== "Fatura" || chaveBanco(fatura.banco) !== chaveBanco(item.banco) ||
          fatura.cartaoId !== (item.cartaoId || "") ||
          (item.faturaAlvo ? fatura.competencia !== item.faturaAlvo : fatura.competencia > competencia)) continue;
      const aplicado = Math.min(restante, fatura.valor);
      fatura.valor -= aplicado;
      restante -= aplicado;
    }
  }
  const saidasPrevistas = vencimentos.filter((item) => item.valor > 0);
  const previsao = new Map();
  function adicionar(data, entrada, saida) {
    if (data < hoje || data > fim) return;
    const anterior = previsao.get(data) || { entrada: 0, saida: 0 };
    previsao.set(data, { entrada: anterior.entrada + entrada, saida: anterior.saida + saida });
  }
  for (const item of saidasPrevistas) adicionar(item.data, 0, item.valor);
  for (const item of confirmados) {
    if (item.dia <= hoje || item.dia > fim) continue;
    if (item.tipo === "transferencia") {
      if (bancosComSaldo.has(chaveBanco(item.banco))) adicionar(item.dia, 0, item.centavos);
      if (bancosComSaldo.has(chaveBanco(item.bancoDestino))) adicionar(item.dia, item.centavos, 0);
    } else if (emCaixa(item) && (item.meio !== "credito" || item.quitacao)) {
      adicionar(item.dia, item.tipo === "entrada" ? item.centavos : 0, item.tipo === "despesa" ? item.centavos : 0);
    }
  }
  const regras = recorrencias.filter((item) => item.ativa && item.meio !== "credito" &&
    (emCaixa(item) || (item.tipo === "entrada" && !item.banco && bancosComSaldo.has("carteira"))));
  for (const mes of new Set([hoje.slice(0, 7), periodos(hoje.slice(0, 7), 1).mes, fim.slice(0, 7)])) {
    for (const regra of regras) {
      const dia = dataNoMes(mes, regra.diaMes);
      if (dia < hoje || dia > fim || dia < regra.proxima ||
          confirmados.some((item) => item.dia === dia && item.tipo === regra.tipo && item.descricao === regra.descricao &&
            chaveBanco(item.banco) === chaveBanco(regra.banco) && item.centavos === regra.centavos)) continue;
      adicionar(dia, regra.tipo === "entrada" ? regra.centavos : 0, regra.tipo === "despesa" ? regra.centavos : 0);
    }
  }
  if (cenario) adicionar(hoje, 0, cenario);
  let saldo = base;
  const linhas = Array.from({ length: dias }, (_, i) => {
    const data = deslocar(hoje, i);
    const { entrada, saida } = previsao.get(data) || { entrada: 0, saida: 0 };
    saldo += entrada - saida;
    return { data, entrada, saida, saldo };
  });
  return { base, linhas, vencimentos: saidasPrevistas, semBase: caixa.total === null };
}

export function alertasDoPeriodo(contas, lancamentos, vencimentos, hoje, antecedencia, limite) {
  const ate = deslocar(hoje, antecedencia);
  const contasAlertadas = antecedencia === null ? [] : vencimentos.filter((item) => item.data <= ate);
  const cartoes = limite === null ? [] : contas.filter((conta) => conta.credito && !conta.arquivado)
    .flatMap((conta) => {
      const { cartoes, compartilhado } = posicoesCredito(conta, lancamentos, hoje);
      if (compartilhado) return [{ banco: conta.banco, ...compartilhado }];
      return cartoes.map(({ cartao, posicao }) => ({ banco: [cartao.banco, cartao.nomeCartao].filter(Boolean).join(" · "),
        limite: cartao.limite, usado: posicao.usado }));
    })
    .filter((cartao) => cartao.limite > 0)
    .map((cartao) => ({ banco: cartao.banco, percentual: arredondarPercentual(cartao.usado, cartao.limite) }))
    .filter((conta) => conta.percentual >= limite).sort((a, b) => b.percentual - a.percentual);
  return { contas: contasAlertadas, cartoes };
}

function csvProjecao(linhas) {
  const decimal = (valor) => (valor / 100).toFixed(2).replace(".", ",");
  return "\ufeff" + ["Data;Entradas previstas (R$);Saídas previstas (R$);Saldo previsto (R$)",
    ...linhas.map((item) => [dataCurta(item.data), decimal(item.entrada), decimal(-item.saida), decimal(item.saldo)].join(";"))
  ].join("\r\n");
}

function agendaICal(vencimentos, antecedencia) {
  const escapar = (valor) => valor.replace(/\\/g, "\\\\").replace(/\r?\n/g, "\\n").replace(/([;,])/g, "\\$1");
  const data = (valor) => valor.replaceAll("-", "");
  const selo = new Date().toISOString().replace(/[-:]|\.\d+/g, "");
  const eventos = vencimentos.flatMap((item) => [
    "BEGIN:VEVENT", "UID:" + crypto.randomUUID() + "@meu-caixa", "DTSTAMP:" + selo,
    "DTSTART;VALUE=DATE:" + data(item.data), "DTEND;VALUE=DATE:" + data(deslocar(item.data, 1)),
    "SUMMARY:" + escapar(item.tipo + " · " + item.titulo), "DESCRIPTION:" + escapar("Valor " + moeda(item.valor)),
    ...(antecedencia === null ? [] : ["BEGIN:VALARM", "ACTION:DISPLAY",
      "TRIGGER:" + (antecedencia === 0 ? "PT0S" : "-P" + antecedencia + "D"),
      "DESCRIPTION:Vencimento no Meu Caixa", "END:VALARM"]),
    "END:VEVENT"
  ]);
  const encoder = new TextEncoder();
  const dobrarLinha = (linha) => {
    let medida = 0;
    let dobrada = "";
    for (const caractere of linha) {
      const bytes = encoder.encode(caractere).length;
      if (medida + bytes > 75) { dobrada += "\r\n "; medida = 1; }
      dobrada += caractere;
      medida += bytes;
    }
    return dobrada;
  };
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Meu Caixa//Vencimentos//PT-BR", ...eventos, "END:VCALENDAR", ""]
    .map(dobrarLinha).join("\r\n");
}

export function montarPrevisao({ el, criar, conta, armazenamento, obter, lerValor }) {
  const chave = "avisos:" + conta;
  const controle = el("previsao-config");
  const prazo = el("alerta-prazo");
  const limite = el("alerta-limite");
  const anterior = armazenamento(chave) || {};
  prazo.value = anterior.prazo ?? "3";
  limite.value = anterior.limite ?? "80";
  let ultima = "";
  let resultados;
  const dias = el("previsao-dias");
  const negativas = el("previsao-negativas");
  const cenario = el("previsao-cenario");
  const valorOpcional = (campo) => campo.value === "" ? null : Number(campo.value);

  function renderizar() {
    const contexto = obter();
    if (!contexto) return;
    const simulado = cenario.value.trim() ? lerValor(cenario.value) : 0;
    el("previsao-erro").textContent = simulado === null ? "Digite o valor da despesa simulada em reais." : "";
    const chaveAtual = JSON.stringify([contexto, dias.value, negativas.checked, simulado, prazo.value, limite.value]);
    if (chaveAtual === ultima) return;
    ultima = chaveAtual;
    const { contas, lancamentos, futuras, hoje, banco, conectado } = contexto;
    const avisos = el("resumo-alertas");
    const lista = el("previsao-linhas");
    if (!conectado) {
      avisos.replaceChildren();
      lista.replaceChildren();
      el("previsao-resultado").textContent = "Aguardando os dados da planilha.";
      el("previsao-calculo").textContent = "";
      el("previsao-csv").disabled = el("previsao-ics").disabled = true;
      el("previsao-ver-saldo").disabled = true;
      return;
    }
    resultados = projetarSaldo({ ...contexto, dias: Number(dias.value), cenario: simulado || 0 });
    const { linhas, base, vencimentos, semBase } = resultados;
    const menor = linhas.reduce((a, b) => a.saldo <= b.saldo ? a : b);
    const primeiro = linhas.find((item) => item.saldo < 0);
    const escopo = banco || "Contas ativas e carteira";
    el("previsao-resultado").textContent = semBase ? "Sem saldo cadastrado para o banco selecionado." :
      escopo + " · Saldo hoje " + moeda(base) + " · Saldo previsto ao final " + moeda(linhas.at(-1).saldo) +
      " · Menor saldo " + moeda(menor.saldo) + " em " + dataCurta(menor.data) +
      (primeiro ? " · Primeiro dia negativo em " + dataCurta(primeiro.data) : "");
    const totaisPrevistos = linhas.reduce((soma, { entrada, saida }) => ({
      entrada: soma.entrada + entrada, saida: soma.saida + saida
    }), { entrada: 0, saida: 0 });
    el("previsao-calculo").textContent = semBase ? "" :
      moeda(base) + " de saldo hoje + " + moeda(totaisPrevistos.entrada) + " de entradas − " +
      moeda(totaisPrevistos.saida) + " de saídas = " + moeda(linhas.at(-1).saldo);
    el("previsao-csv").disabled = semBase;
    el("previsao-ver-saldo").disabled = semBase;
    el("previsao-ics").disabled = !vencimentos.length;
    lista.replaceChildren(...(semBase ? [] : linhas.filter((item) => !negativas.checked || item.saldo < 0).map((item) => {
      const linha = criar("tr");
      linha.append(criar("td", "", dataCurta(item.data)),
        criar("td", "previsao-movimento value-in", (item.entrada ? "+ " : "") + moeda(item.entrada)),
        criar("td", "previsao-movimento value-out", item.saida ? "− " + moeda(item.saida) : moeda(0)),
        criar("td", item.saldo < 0 ? "value-out" : "", moeda(item.saldo)));
      return linha;
    })));
    el("previsao-vazia").hidden = semBase || !negativas.checked || Boolean(primeiro);
    const notificacoes = alertasDoPeriodo(contas.filter((item) => !banco || chaveBanco(item.banco) === chaveBanco(banco)),
      lancamentos, proximosVencimentos(contas, lancamentos, futuras, hoje, banco), hoje, valorOpcional(prazo), valorOpcional(limite));
    avisos.replaceChildren(...notificacoes.contas.slice(0, 5).map((item) => criar("li", "",
      item.tipo + " · " + item.titulo + " · " + dataCurta(item.data) + " · " + moeda(item.valor))),
      ...notificacoes.cartoes.map((item) => criar("li", "", item.banco + " · " + item.percentual + "% do limite usado")));
    el("resumo-alertas-vazio").hidden = Boolean(avisos.childElementCount);
  }

  for (const campo of [dias, negativas]) campo.addEventListener("change", renderizar);
  cenario.addEventListener("input", renderizar);
  controle.addEventListener("change", () => {
    armazenamento(chave, { prazo: prazo.value, limite: limite.value });
    renderizar();
  });
  el("previsao-csv").addEventListener("click", () =>
    baixar("meu-caixa-projecao.csv", csvProjecao(resultados.linhas), "text/csv;charset=utf-8"));
  el("previsao-ics").addEventListener("click", () =>
    baixar("meu-caixa-vencimentos.ics", agendaICal(resultados.vencimentos, valorOpcional(prazo)), "text/calendar;charset=utf-8"));
  return renderizar;
}
