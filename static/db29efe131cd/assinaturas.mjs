import { chaveBanco } from "./bancos.mjs";
import { normalizar } from "./frase.mjs";
import { dataCurta, moeda, periodos } from "./recursos.mjs";

export function analisarCobrancas(lancamentos, mes) {
  const anterior = periodos(mes, -1).mes;
  const grupos = new Map();
  for (const item of lancamentos) {
    if (!item.revisado || item.tipo !== "despesa" || item.quitacao || item.grupo || item.contaFutura) continue;
    const competencia = item.dia.slice(0, 7);
    if (competencia !== mes && competencia !== anterior) continue;
    const chave = [normalizar(item.descricao).trim().replace(/[^a-z0-9]+/g, " "), chaveBanco(item.banco)].join("|");
    if (!grupos.has(chave)) grupos.set(chave, { anterior: [], atual: [] });
    grupos.get(chave)[competencia === mes ? "atual" : "anterior"].push(item);
  }
  const recorrentes = [];
  const parecidas = [];
  for (const { atual, anterior } of grupos.values()) {
    if (atual.length === 1 && anterior.length === 1) {
      const mudou = atual[0].centavos - anterior[0].centavos;
      recorrentes.push({ item: atual[0], anterior: anterior[0], mudou });
    }
    if (atual.length < 2) continue;
    const ordenados = [...atual].sort((a, b) => a.dia.localeCompare(b.dia));
    for (let i = 1; i < ordenados.length; i++) {
      const primeiro = ordenados[i - 1], seguinte = ordenados[i];
      const dias = Number(seguinte.dia.slice(-2)) - Number(primeiro.dia.slice(-2));
      if (dias <= 3 && Math.abs(seguinte.centavos - primeiro.centavos) <= Math.round(primeiro.centavos * .03)) {
        parecidas.push({ primeiro, seguinte });
      }
    }
  }
  recorrentes.sort((a, b) => b.mudou - a.mudou || a.item.descricao.localeCompare(b.item.descricao, "pt-BR"));
  return { recorrentes, parecidas };
}

export function montarAssinaturas({ el, criar, obter, editar }) {
  const painel = el("assinaturas");
  const somenteAumentos = el("assinaturas-aumentos");
  const lista = el("assinaturas-lista");
  let assinatura = "";
  function renderizar() {
    const { lancamentos, mes, conectado } = obter();
    const dados = analisarCobrancas(lancamentos, mes);
    const estado = JSON.stringify([dados, conectado, mes, somenteAumentos.checked]);
    if (estado === assinatura) return;
    assinatura = estado;
    function linha(titulo, descricao, item) {
      const li = criar("li", "historico-linha");
      const info = criar("div");
      info.append(criar("strong", "", titulo), criar("small", "muted", descricao));
      const botao = criar("button", "btn btn-sm btn-outline-secondary", "Ver lançamento");
      botao.type = "button";
      botao.addEventListener("click", () => editar(item));
      li.append(info, botao);
      return li;
    }
    const recorrentes = dados.recorrentes.filter(({ mudou }) => !somenteAumentos.checked || mudou > 0);
    lista.replaceChildren(...(recorrentes.length ? recorrentes.map(({ item, anterior, mudou }) =>
      linha(item.descricao, [item.banco, moeda(anterior.centavos) + " → " + moeda(item.centavos),
        mudou > 0 && "Aumento de " + moeda(mudou)].filter(Boolean).join(" · "), item))
      : [criar("li", "muted", conectado ? "Nenhuma cobrança com esse filtro." : "Aguardando a planilha.")]));
    el("assinaturas-parecidas").replaceChildren(...(dados.parecidas.length ? dados.parecidas.map(({ primeiro, seguinte }) =>
      linha(seguinte.descricao, [seguinte.banco, dataCurta(primeiro.dia) + " e " + dataCurta(seguinte.dia),
        moeda(primeiro.centavos) + " / " + moeda(seguinte.centavos)].filter(Boolean).join(" · "), seguinte))
      : [criar("li", "muted", conectado ? "Nenhuma cobrança parecida no mês." : "Aguardando a planilha.")]));
  }
  somenteAumentos.addEventListener("change", renderizar);
  painel.addEventListener("toggle", () => { if (painel.open) renderizar(); });
  return () => { if (painel.open) renderizar(); };
}
