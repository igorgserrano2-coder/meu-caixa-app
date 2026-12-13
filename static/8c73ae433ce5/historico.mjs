import { dataCurta, descricaoLinha, detalhesPagamento, moeda } from "./recursos.mjs";
import { normalizar } from "./frase.mjs";

const horario = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" });
const acoes = { edicao: "Editado", exclusao: "Excluído", restauracao: "Restaurado" };
const tipoRegistro = (entidade) => entidade === "futura" ? "Conta futura" : "Lançamento";

function detalhes(item) {
  const dia = item.dia || item.vencimento;
  return [dia && dataCurta(dia), moeda(item.centavos), detalhesPagamento(item), item.categoria,
    item.mensal && "Mensal",
    Object.hasOwn(item, "revisado") && (item.revisado ? "Confirmado" : "Pendente")
  ].filter(Boolean).join(" · ");
}

export function montarHistorico({ el, criar, api, restaurado }) {
  const painel = el("historico-painel");
  const recarregar = el("historico-recarregar");
  const status = el("historico-status");
  const lixeira = el("historico-excluidos");
  const alteracoes = el("historico-alteracoes");
  const busca = el("historico-busca");
  let ocupado = false;
  let dados = null;

  function resumo(caixa, titulo, descricao) {
    caixa.append(criar("strong", "", titulo), criar("small", "muted", descricao));
    return caixa;
  }

  function renderizar({ excluidos, alteracoes: recentes }) {
    const termo = normalizar(busca.value.trim());
    if (termo) {
      const combina = (item) => item && normalizar(descricaoLinha(item) + " " + detalhes(item)).includes(termo);
      excluidos = excluidos.filter(({ item }) => combina(item));
      recentes = recentes.filter(({ anterior, atual }) => combina(anterior) || combina(atual));
    }
    lixeira.replaceChildren(...(excluidos.length ? excluidos.map(({ item, entidade, data }) => {
      const linha = criar("li", "historico-linha");
      const texto = resumo(criar("div"), descricaoLinha(item), tipoRegistro(entidade) + " · " + detalhes(item));
      texto.append(criar("small", "muted", "Excluído em " + horario.format(new Date(data))));
      const botao = criar("button", "btn btn-sm btn-outline-secondary", "Restaurar");
      botao.type = "button";
      botao.setAttribute("aria-label", "Restaurar " + descricaoLinha(item));
      botao.addEventListener("click", () => carregar({ entidade, id: item.id, versao: item.versao }, botao));
      linha.append(texto, botao);
      return linha;
    }) : [criar("li", "muted", "Nenhum item excluído para restaurar.")]));
    alteracoes.replaceChildren(...(recentes.length ? recentes.map(({ anterior, atual, entidade, data, acao }) => {
      const linha = criar("li", "historico-linha");
      const evento = criar("details");
      const item = atual || anterior;
      evento.append(resumo(criar("summary"), descricaoLinha(item),
        acoes[acao] + " · " + tipoRegistro(entidade) + " · " + horario.format(new Date(data))));
      for (const [momento, registro] of [["Antes", anterior], ["Depois", atual]]) {
        if (!registro) continue;
        evento.append(resumo(criar("div", "historico-versao"),
          momento + " · " + descricaoLinha(registro), detalhes(registro)));
      }
      linha.append(evento);
      return linha;
    }) : [criar("li", "muted", "Nenhuma alteração registrada.")]));
  }

  async function carregar(pedido, botao) {
    if (ocupado) return;
    ocupado = true;
    recarregar.disabled = true;
    if (botao) botao.disabled = true;
    status.textContent = pedido ? "Restaurando item…" : "Carregando histórico…";
    let restaurou = false;
    try {
      if (pedido) {
        const salvo = await api("historico/restaurar", "POST", pedido);
        restaurou = true;
        restaurado(pedido.entidade, salvo);
      }
      dados = await api("historico");
      renderizar(dados);
      status.textContent = pedido ? "Item restaurado." : "";
    } catch (erro) {
      status.textContent = restaurou ? "Item restaurado. Atualize o histórico para conferir a lista." : erro.message;
    } finally {
      ocupado = false;
      recarregar.disabled = false;
      if (botao) botao.disabled = false;
      if (restaurou) recarregar.focus();
    }
  }

  recarregar.addEventListener("click", () => carregar());
  busca.addEventListener("input", () => { if (dados) renderizar(dados); });
  painel.addEventListener("toggle", () => { if (painel.open) carregar(); });
  return { fechar: () => { painel.open = false; } };
}
