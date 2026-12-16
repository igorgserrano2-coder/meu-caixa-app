import { dataCurta, dataNoMes, moeda, periodos } from "./recursos.mjs";

export function montarGestao({ el, criar, estado, dialogo, mensagem, atualizaConfig, editar, formulario, hoje, lerValor }) {
  const configuracao = () => estado().config;

  function botao(texto, acao, classe = "btn-outline-secondary") {
    const b = criar("button", "btn btn-sm " + classe, texto);
    b.type = "button";
    b.addEventListener("click", () => Promise.resolve(acao()).catch((erro) => mensagem(erro.message, true)));
    return b;
  }

  function vazio() { return criar("p", "muted", "Nenhum registro por enquanto."); }
  function linha(texto, detalhes, botoes = []) {
    const grupo = criar("div", "config-item");
    const info = criar("div");
    info.append(criar("strong", "", texto), criar("small", "muted", detalhes));
    grupo.append(info, ...botoes);
    return grupo;
  }
  function remover(tipo, chave, valor, nome) {
    return botao("Remover", async () => {
      if (await dialogo("Remover " + nome + "?", "A alteração vale para os próximos lançamentos.")) {
        await atualizaConfig(tipo, (itens) => itens.filter((item) => item[chave] !== valor));
      }
    });
  }

  function renderizar(mes, filtrados) {
    const { favoritos, recorrencias, orcamentos } = configuracao();
    el("favoritos").replaceChildren(...(favoritos.length ? favoritos.map((item) =>
      linha(item.descricao, item.categoria || item.banco || "Favorito", [
        botao("Usar", () => editar({ ...item, id: undefined, dia: hoje() })),
        remover("favoritos", "id", item.id, item.descricao)
      ])
    ) : [vazio()]));
    el("recorrencias").replaceChildren(...(recorrencias.length ? recorrencias.map((item) =>
      linha(item.descricao, moeda(item.centavos) + " · " + (item.ativa ? "Próxima " : "Pausada · ") + dataCurta(item.proxima), [
        botao("Editar", () => editar({ ...item, id: undefined, dia: item.proxima, regra: item.id })),
        botao(item.ativa ? "Pausar" : "Retomar", () => {
          return atualizaConfig("recorrencias", (itens) => {
            return itens.map((a) => {
              if (a.id !== item.id) return a;
              if (a.ativa) return { ...a, ativa: false };
              const dataAtual = hoje();
              let proxima = a.proxima;
              if (proxima < dataAtual) proxima = dataNoMes(dataAtual.slice(0, 7), a.diaMes);
              if (proxima < dataAtual) proxima = dataNoMes(periodos(dataAtual.slice(0, 7), 1).mes, a.diaMes);
              return { ...a, ativa: true, proxima };
            });
          });
        }),
        remover("recorrencias", "id", item.id, item.descricao)
      ])
    ) : [vazio()]));

    el("orcamentos").replaceChildren(...(orcamentos.length ? orcamentos.map((limite) => {
      const gasto = filtrados.filter((item) => !item.quitacao && (item.tipo === "despesa" || item.estornoDe) && item.categoria === limite.categoria)
        .reduce((valor, item) => valor + (item.estornoDe ? -item.centavos : item.centavos), 0);
      const falta = limite.centavos - gasto;
      const no = criar("div");
      no.append(linha(limite.categoria, moeda(gasto) + " de " + moeda(limite.centavos) + " · " +
        (falta < 0 ? "Excedeu " : "Restam ") + moeda(Math.abs(falta)), [
        remover("orcamentos", "categoria", limite.categoria, limite.categoria)
      ]));
      const progresso = criar("progress", falta < 0 ? "estourado" : "");
      progresso.max = limite.centavos;
      progresso.value = Math.max(0, Math.min(gasto, limite.centavos));
      progresso.setAttribute("aria-label", "Orçamento de " + limite.categoria);
      no.append(progresso);
      return no;
    }) : [vazio()]));

    const atalhos = el("atalhos-favoritos");
    const assinatura = JSON.stringify(favoritos);
    if (atalhos.dataset.dados !== assinatura) {
      atalhos.dataset.dados = assinatura;
      atalhos.replaceChildren(...favoritos.map((item) => botao(item.descricao,
        () => editar({ ...item, id: undefined, dia: hoje(), centavos: 0, focoValor: true }))));
      atalhos.hidden = !favoritos.length;
    }
  }

  formulario("orcamento-form", async () => {
    const categoria = el("orcamento-categoria").value.trim();
    const centavos = lerValor(el("orcamento-valor").value);
    if (!centavos) throw new Error("Digite um limite maior que zero.");
    await atualizaConfig("orcamentos", (itens) => [...itens.filter((a) => a.categoria !== categoria), { categoria, centavos }]);
    el("orcamento-form").reset();
  });
  return renderizar;
}
