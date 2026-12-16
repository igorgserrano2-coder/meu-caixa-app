import { cartoesDoBanco, chaveBanco, contasDisponiveis, posicaoCartao, situacaoFatura } from "./bancos.mjs";
import { revelarGrafico } from "./aparencia.mjs";
import { coresDoBanco } from "./cores-banco.mjs";
import { baixarFaturasCSV, baixarFaturasPDF, imprimirFaturas } from "./relatorios.mjs";
import { dataCurta, descricaoLinha, faturaDe, mesNome, moeda, periodos } from "./recursos.mjs";

const somar = (lista) => lista.reduce((soma, item) => ({
  total: soma.total + item.total, pago: soma.pago + item.pago, aberto: soma.aberto + item.aberto
}), { total: 0, pago: 0, aberto: 0 });

const situacoes = {
  abertas: (item) => item.aberto > 0,
  fechadas: (item) => item.situacao === "Fechada" || item.situacao === "Vencida",
  quitadas: (item) => item.situacao === "Quitada" && item.pago > 0,
  todas: () => true
};

export function consultarFaturas(contas, lancamentos, atual, { mes, banco, filtro }) {
  const bancos = contas.filter((conta) => conta.credito && (!banco || chaveBanco(conta.banco) === banco));
  const linhas = [];
  const semVencimento = [];
  for (const conta of bancos.flatMap(cartoesDoBanco)) {
    const ciclo = faturaDe(atual, conta).competencia;
    const posicao = posicaoCartao(conta, lancamentos, atual);
    if (posicao.semDistribuir) semVencimento.push({ conta, centavos: posicao.semDistribuir });
    for (const fatura of posicao.faturas) {
      if (!fatura.vencimento.startsWith(mes + "-") || (!fatura.total && !fatura.pago)) continue;
      const item = { ...fatura, conta, situacao: situacaoFatura(fatura, ciclo, atual) };
      if (situacoes[filtro](item)) linhas.push(item);
    }
  }
  linhas.sort((a, b) => a.vencimento.localeCompare(b.vencimento) || a.conta.banco.localeCompare(b.conta.banco, "pt-BR"));
  return { mes, linhas, totais: somar(linhas), semVencimento };
}

export function montarCentralFaturas({ el, criar, estado, editar, hoje, mensagem, conectado, abrirRelatorio, mostrarContasFuturas }) {
  const campoMes = el("faturas-mes");
  const campoBanco = el("faturas-banco");
  const campoFiltro = el("faturas-filtro");
  campoMes.value = hoje().slice(0, 7);
  let exibido;
  const abertos = new Set();
  let assinaturaLista;

  function renderizarGrafico(linhas) {
    const grafico = el("grafico-faturas");
    const grupos = new Map();
    for (const item of linhas) {
      const banco = item.conta.banco;
      if (!grupos.has(banco)) grupos.set(banco, []);
      grupos.get(banco).push(item);
    }
    const barras = [...grupos].map(([banco, itens]) => ({
      banco, cor: coresDoBanco(banco, itens[0].conta.cores).barra, ...somar(itens)
    }))
      .sort((a, b) => b.aberto - a.aberto || b.pago - a.pago);
    const assinatura = JSON.stringify(barras);
    if (grafico.dataset.dados === assinatura) return;
    grafico.dataset.dados = assinatura;
    if (!barras.length) {
      grafico.replaceChildren(criar("p", "muted", "Nenhuma fatura para esses filtros."));
      return;
    }
    const maior = Math.max(1, ...barras.map((item) => item.aberto + item.pago));
    grafico.replaceChildren(...barras.map(({ banco, cor, aberto, pago }) => {
      const grupo = criar("div", "barras-faturas");
      const cab = criar("div", "topo-barras-fatura");
      cab.append(criar("strong", "", banco), criar("span", "muted", moeda(aberto) + " a pagar · " + moeda(pago) + " pago"));
      const trilho = criar("div", "trilho-fatura");
      trilho.setAttribute("aria-hidden", "true");
      if (cor) trilho.style.setProperty("--fatura-cor-banco", cor);
      for (const [classe, valor] of [["", aberto], ["pagas", pago]]) {
        const barra = criar("span", classe);
        barra.style.setProperty("--largura", (100 * valor / maior) + "%");
        trilho.append(barra);
      }
      grupo.append(cab, trilho);
      return grupo;
    }));
    revelarGrafico(grafico);
  }

  function renderizar() {
    const { config, lancamentos, contasFuturas } = estado();
    const contas = contasDisponiveis(config);
    const escolhido = campoBanco.value;
    const bancos = new Map(contas.filter((conta) => conta.credito).map((conta) =>
      [chaveBanco(conta.banco), conta.banco + (conta.arquivado ? " (excluído)" : "")]));
    for (const conta of contasFuturas) {
      const chave = chaveBanco(conta.banco);
      if (chave && !bancos.has(chave)) bancos.set(chave, conta.banco);
    }
    const opcoes = [new Option("Todos os bancos", ""), ...[...bancos].sort((a, b) => a[1].localeCompare(b[1], "pt-BR"))
      .map(([chave, nome]) => new Option(nome, chave))];
    const assinatura = JSON.stringify(opcoes.map((opcao) => [opcao.text, opcao.value]));
    if (campoBanco.dataset.dados !== assinatura) {
      campoBanco.replaceChildren(...opcoes);
      campoBanco.dataset.dados = assinatura;
      if (opcoes.some((opcao) => opcao.value === escolhido)) campoBanco.value = escolhido;
    }
    const mes = campoMes.value || hoje().slice(0, 7);
    const banco = campoBanco.value;
    const filtro = campoFiltro.value;
    const dados = consultarFaturas(contas, lancamentos, hoje(), { mes, banco, filtro });
    const contexto = [mesNome(mes, true), campoBanco.selectedOptions[0]?.text || "Todos os bancos", campoFiltro.selectedOptions[0].text].join(" · ");
    exibido = { ...dados, contexto };
    el("faturas-contexto").textContent = contexto;
    el("faturas-a-pagar").textContent = conectado() ? moeda(dados.totais.aberto) : "—";
    el("faturas-pagas").textContent = conectado() ? moeda(dados.totais.pago) : "—";
    el("faturas-total").textContent = conectado() ? moeda(dados.totais.total) : "—";
    const quantidade = dados.linhas.length;
    el("faturas-contagem").textContent = quantidade + (quantidade === 1 ? " fatura" : " faturas");
    const nota = el("faturas-sem-vencimento");
    nota.hidden = !dados.semVencimento.length;
    el("faturas-sem-vencimento-lista").replaceChildren(...dados.semVencimento.map(({ conta, centavos }) => {
      const linha = criar("li", "fatura-sem-data");
      linha.append(criar("span", "", [conta.banco, conta.nomeCartao].filter(Boolean).join(" · ")),
        criar("strong", "", moeda(centavos)));
      return linha;
    }));
    for (const id of ["csv-faturas", "imprimir-faturas", "pdf-faturas"]) el(id).disabled = !conectado() || !quantidade;
    renderizarGrafico(dados.linhas);
    const assinaturaAtual = JSON.stringify([dados.linhas, conectado(), config.encargosFatura, hoje()]);
    if (assinaturaAtual !== assinaturaLista) {
      assinaturaLista = assinaturaAtual;
      el("faturas-lista").replaceChildren(...dados.linhas.map((item) => {
        const row = criar("div", "linha-central-fatura");
        const resumo = criar("div");
        resumo.append(criar("strong", "", [item.conta.banco, item.conta.nomeCartao].filter(Boolean).join(" · ")), criar("small", "muted",
          "Vence em " + dataCurta(item.vencimento) + " · " + item.situacao + (item.conta.arquivado ? " · Banco excluído" : "")));
        const valores = criar("div", "valor-fatura");
        valores.append(criar("strong", "", moeda(item.aberto)), criar("small", "muted", "A pagar · Total " + moeda(item.total)));
        row.append(resumo, valores);
        const acoes = criar("div", "futura-linha-acoes");
        const destino = { banco: item.conta.banco, faturaAlvo: item.chave, cartaoId: item.conta.cartaoId, dia: hoje() };
        if (config.encargosFatura && !item.conta.arquivado && conectado()) {
          const encargos = criar("button", "btn btn-outline-secondary btn-sm", "Adicionar encargos");
          encargos.type = "button";
          encargos.addEventListener("click", () => editar({
            ...destino, meio: "credito", descricao: "Encargos da fatura"
          }));
          acoes.append(encargos);
        }
        if (item.aberto && !item.conta.arquivado && conectado()) {
          const pagar = criar("button", "btn btn-outline-secondary btn-sm", "Registrar pagamento");
          pagar.type = "button";
          pagar.addEventListener("click", () => editar({
            ...destino, meio: "transferencia", quitacao: true, centavos: item.aberto, descricao: "Pagamento de fatura"
          }));
          acoes.append(pagar);
        }
        if (acoes.childElementCount) row.append(acoes);
        if (item.encargos?.length) {
          const detalhes = criar("div", "encargos-fatura");
          for (const encargo of item.encargos) {
            const linha = criar("div", "encargo-fatura");
            linha.append(criar("small", "muted", descricaoLinha(encargo) + " · " + dataCurta(encargo.dia) +
              " · " + moeda(encargo.centavos) + " incluídos no total"));
            if (conectado()) {
              const alterar = criar("button", "btn btn-outline-secondary btn-sm", "Editar");
              alterar.type = "button";
              alterar.setAttribute("aria-label", "Editar encargos de " + dataCurta(encargo.dia) + " · " + moeda(encargo.centavos));
              alterar.addEventListener("click", () => editar(encargo));
              linha.append(alterar);
            }
            detalhes.append(linha);
          }
          row.append(detalhes);
        }
        const composicao = criar("details", "encargos-fatura");
        const chave = chaveBanco(item.conta.banco) + "/" + (item.conta.cartaoId || "") + "/" + item.chave;
        composicao.open = abertos.has(chave);
        composicao.addEventListener("toggle", () => composicao.open ? abertos.add(chave) : abertos.delete(chave));
        composicao.append(criar("summary", "", "Detalhar fatura"));
        const linhas = [
          ...(item.inicial ? [["Saldo inicial da fatura", item.inicial]] : []),
          ...(item.creditoAnterior ? [["Crédito da fatura anterior", -item.creditoAnterior]] : []),
          ...(item.movimentos || []).map((movimento) => [dataCurta(movimento.dia) + " · " + descricaoLinha(movimento),
            movimento.tipo === "entrada" ? -movimento.centavos : movimento.centavos]),
          ...(item.pagamentos || []).map(({ item, centavos }) => [dataCurta(item.dia) + " · Pagamento de fatura", -centavos])
        ];
        const lista = criar("dl", "composicao-fatura");
        for (const [rotulo, centavos] of linhas) {
          const detalhe = criar("div", "encargo-fatura");
          detalhe.append(criar("dt", "", rotulo), criar("dd", "", moeda(centavos)));
          lista.append(detalhe);
        }
        composicao.append(lista);
        row.append(composicao);
        return row;
      }));
      if (!quantidade) el("faturas-lista").append(criar("p", "muted", "Nenhum vencimento no mês com essa seleção."));
    }
    if (!el("faturas-contas-futuras").hidden) mostrarContasFuturas(mes, { central: true, banco });
  }

  for (const campo of [campoMes, campoBanco, campoFiltro]) campo.addEventListener("change", renderizar);
  for (const [id, deslocamento] of [["faturas-anterior", -1], ["faturas-seguinte", 1]]) {
    el(id).addEventListener("click", () => {
      const mes = periodos(campoMes.value || hoje().slice(0, 7), deslocamento).mes;
      if (mes.length === 7 && mes >= campoMes.min && mes <= campoMes.max) campoMes.value = mes;
      renderizar();
    });
  }
  el("abrir-relatorio-faturas").addEventListener("click", abrirRelatorio);
  el("csv-faturas").addEventListener("click", () => baixarFaturasCSV(exibido));
  el("imprimir-faturas").addEventListener("click", () => imprimirFaturas(exibido, el("relatorio-impresso")));
  el("pdf-faturas").addEventListener("click", async ({ currentTarget }) => {
    currentTarget.disabled = true;
    try { await baixarFaturasPDF(exibido); }
    catch { mensagem("O gerador de PDF não carregou. Tente novamente ou use Imprimir.", true); }
    finally { currentTarget.disabled = !conectado() || !exibido.linhas.length; }
  });
  return renderizar;
}
