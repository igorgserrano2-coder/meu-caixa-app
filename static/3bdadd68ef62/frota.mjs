import { dataCurta, descricaoLinha, moeda, novoId, periodos, totais } from "./recursos.mjs";

const nomeDe = ({ nome, placa }) => placa ? nome + " · " + placa : nome;

export function resumoFrota(veiculos, lancamentos, mes) {
  const { inicio, fim } = periodos(mes);
  const registros = new Map(veiculos.map(({ id }) => [id, []]));
  for (const linha of lancamentos) {
    if (!linha.revisado || linha.quitacao || linha.tipo === "transferencia" || linha.dia < inicio || linha.dia > fim) continue;
    registros.get(linha.veiculoId)?.push(linha);
  }
  return veiculos.map((veiculo) => {
    const linhas = registros.get(veiculo.id);
    return { veiculo, linhas, ...totais(linhas) };
  });
}

export function montarFrota({ el, criar, estado, atualizaConfig, editar, formulario, dialogo, mensagem, hoje }) {
  const campo = el("frota-filtro");
  const modal = el("frota-dialogo");
  let emEdicao = null;
  let mes;

  function abrir(veiculo = null) {
    emEdicao = veiculo;
    el("frota-titulo").textContent = veiculo ? "Editar veículo" : "Cadastrar veículo";
    el("frota-nome").value = veiculo?.nome || "";
    el("frota-placa").value = veiculo?.placa || "";
    el("frota-arquivar").hidden = !veiculo;
    el("frota-arquivar").textContent = veiculo?.arquivado ? "Reativar veículo" : "Arquivar veículo";
    modal.showModal();
  }

  async function guardar(item) {
    await atualizaConfig("veiculos", (veiculos) => [...veiculos.filter(({ id }) => id !== item.id), item]);
    campo.value = item.id;
    renderizar(mes);
    modal.close();
  }

  formulario("frota-form", async () => {
    const nome = el("frota-nome").value.trim();
    const placa = el("frota-placa").value.trim().toUpperCase().replace(/[\s-]/g, "");
    if (!nome) throw new Error("Informe o nome do veículo.");
    await guardar({ ...(emEdicao || { id: novoId(), arquivado: false }), nome, placa });
  });

  el("frota-arquivar").addEventListener("click", async ({ currentTarget }) => {
    const veiculo = emEdicao;
    if (!veiculo) return;
    currentTarget.disabled = true;
    try {
      if (!veiculo.arquivado && !await dialogo("Arquivar veículo?", nomeDe(veiculo) + " continuará no histórico da frota.", [], "Arquivar")) return;
      await guardar({ ...veiculo, arquivado: !veiculo.arquivado });
    } catch (erro) { mensagem(erro.message, true); }
    finally { currentTarget.disabled = false; }
  });

  const selecionado = () => estado().config.veiculos.find(({ id }) => id === campo.value);
  el("frota-novo").addEventListener("click", () => abrir());
  el("frota-editar").addEventListener("click", () => abrir(selecionado()));
  for (const tipo of ["entrada", "despesa"]) el("frota-" + tipo).addEventListener("click", () => {
    const veiculo = selecionado();
    if (veiculo && !veiculo.arquivado) editar({ tipo, dia: hoje(), veiculoId: veiculo.id });
  });

  function renderizar(referencia) {
    mes = referencia;
    const { config, lancamentos } = estado();
    el("frota").hidden = !config.frota;
    if (!config.frota) return;
    const veiculos = [...config.veiculos].sort((a, b) => Number(a.arquivado) - Number(b.arquivado) || a.nome.localeCompare(b.nome, "pt-BR"));
    const opcoes = JSON.stringify(veiculos);
    if (campo.dataset.dados !== opcoes) {
      const id = campo.value;
      campo.dataset.dados = opcoes;
      campo.replaceChildren(new Option("Todos os veículos", ""), ...veiculos.map((item) =>
        new Option(nomeDe(item) + (item.arquivado ? " (arquivado)" : ""), item.id)));
      campo.value = veiculos.some((item) => item.id === id) ? id : "";
    }
    const atual = selecionado();
    const quadros = resumoFrota(atual ? [atual] : veiculos, lancamentos, mes);
    const corpo = el("frota-linhas");
    const assinatura = JSON.stringify([atual?.id, quadros]);
    if (corpo.dataset.dados === assinatura) return;
    corpo.dataset.dados = assinatura;
    el("frota-editar").disabled = !atual;
    for (const tipo of ["entrada", "despesa"]) el("frota-" + tipo).disabled = !atual || atual.arquivado;
    for (const [id, chave] of [["entradas", "entrada"], ["despesas", "despesa"], ["resultado", "saldo"]]) {
      const saldo = quadros.reduce((soma, item) => soma + item[chave], 0);
      const campo = el("frota-" + id);
      campo.textContent = moeda(saldo);
      campo.classList.toggle("value-out", saldo < 0);
    }
    el("frota-quadro").hidden = Boolean(atual) || !veiculos.length;
    const vazio = el("frota-vazio");
    const lista = el("frota-lancamentos");
    const itens = atual ? quadros[0].linhas : [];
    lista.hidden = !itens.length;
    vazio.hidden = atual ? Boolean(itens.length) : Boolean(veiculos.length);
    vazio.textContent = atual ? "Nenhum lançamento confirmado para este veículo no mês." : "Cadastre o primeiro veículo para começar.";
    if (atual) {
      lista.replaceChildren(...itens.map((item) => {
        const linha = criar("div", "config-item");
        const info = criar("div");
        info.append(criar("strong", "", descricaoLinha(item)), criar("small", "muted", dataCurta(item.dia) + " · " + moeda(item.centavos)));
        const botao = criar("button", "btn btn-outline-secondary btn-sm", "Editar");
        botao.type = "button";
        botao.addEventListener("click", () => editar(item));
        linha.append(info, botao);
        return linha;
      }));
    } else {
      corpo.replaceChildren(...quadros.map(({ veiculo, entrada, despesa, saldo }) => {
        const linha = criar("tr");
        const titulo = criar("th");
        titulo.scope = "row";
        const botao = criar("button", "btn btn-outline-secondary btn-sm", nomeDe(veiculo));
        botao.type = "button";
        botao.addEventListener("click", () => { campo.value = veiculo.id; renderizar(mes); });
        titulo.append(botao);
        if (veiculo.arquivado) titulo.append(criar("small", "muted", "Arquivado"));
        linha.append(titulo, criar("td", "", moeda(entrada)), criar("td", "", moeda(despesa)),
          criar("td", saldo < 0 ? "value-out" : "", moeda(saldo)));
        return linha;
      }));
    }
  }

  campo.addEventListener("change", () => renderizar(mes));
  return renderizar;
}
