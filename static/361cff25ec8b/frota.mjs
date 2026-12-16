import { dataCurta, descricaoLinha, mesNome, moeda, novoId, periodos, totais } from "./recursos.mjs";

const campos = {
  nome: "Modelo", placa: "Placa", marca: "Marca", apelido: "Apelido", ano: "Ano",
  cor: "Cor", combustivel: "Combustível", quilometragem: "Quilometragem", observacoes: "Observações"
};
const series = [["entrada", "Entradas", "value-in"], ["despesa", "Despesas", "value-out"]];
const classeLucro = (valor) => valor < 0 ? "value-out" : valor > 0 ? "value-in" : "";

export const nomeVeiculo = ({ nome, apelido, placa }) => [apelido || nome, placa].filter(Boolean).join(" · ");
export const lancamentosPessoais = (linhas) => linhas.filter((item) => !item.veiculoId);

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

export function montarFrota({ el, criar, estado, atualizaConfig, editar, dialogo, hoje, conectado }) {
  const campo = el("frota-filtro");
  const modal = el("frota-dialogo");
  const form = el("frota-form");
  const erro = el("frota-erro");
  let emEdicao = null;
  let mes;
  let assinatura;
  let veiculosAnteriores;

  function mostrarErro(texto = "") {
    erro.textContent = texto;
    erro.hidden = !texto;
  }

  function abrir(veiculo = null) {
    emEdicao = veiculo;
    mostrarErro();
    el("frota-titulo").textContent = veiculo ? "Editar veículo" : "Cadastrar veículo";
    for (const chave of Object.keys(campos)) el("frota-" + chave).value = veiculo?.[chave] ?? "";
    el("frota-arquivar").hidden = !veiculo;
    el("frota-arquivar").textContent = veiculo?.arquivado ? "Reativar veículo" : "Arquivar veículo";
    modal.showModal();
  }

  function selecionar(id) {
    campo.value = id;
    renderizar(mes);
  }

  async function guardar(item) {
    await atualizaConfig("veiculos", (veiculos) => [...veiculos.filter(({ id }) => id !== item.id), item]);
    renderizar(mes);
    selecionar(item.id);
    modal.close();
  }

  async function executar(acao) {
    const acoes = [form.querySelector('button[type="submit"]'), el("frota-arquivar")];
    for (const controle of acoes) controle.disabled = true;
    mostrarErro();
    try { await acao(); }
    catch (falha) { mostrarErro(falha.message); }
    finally { for (const controle of acoes) controle.disabled = false; }
  }

  form.addEventListener("submit", (evento) => {
    evento.preventDefault();
    executar(async () => {
      const dados = Object.fromEntries(Object.keys(campos).map((chave) => [chave, el("frota-" + chave).value.trim()]));
      dados.placa = dados.placa.toUpperCase().replace(/[\s-]/g, "");
      if (!dados.nome || !/^[A-Z0-9]{1,10}$/.test(dados.placa)) throw new Error("Informe o modelo e uma placa válida.");
      await guardar({ ...(emEdicao || { id: novoId(), arquivado: false }), ...dados });
    });
  });

  el("frota-arquivar").addEventListener("click", () => executar(async () => {
    const veiculo = emEdicao;
    if (!veiculo.arquivado && !await dialogo("Arquivar veículo?", nomeVeiculo(veiculo) + " continuará no histórico da frota.", [], "Arquivar")) return;
    await guardar({ ...veiculo, arquivado: !veiculo.arquivado });
  }));

  const selecionado = () => estado().config.veiculos.find(({ id }) => id === campo.value);
  el("frota-novo").addEventListener("click", () => abrir());
  el("frota-editar").addEventListener("click", () => abrir(selecionado()));
  for (const [tipo] of series) el("frota-" + tipo).addEventListener("click", () => {
    editar({ tipo, dia: hoje(), veiculoId: campo.value, daFrota: true });
  });

  function botaoVeiculo(veiculo) {
    const botao = criar("button", "frota-veiculo", nomeVeiculo(veiculo));
    botao.type = "button";
    botao.addEventListener("click", () => { selecionar(veiculo.id); campo.focus(); });
    return botao;
  }

  function renderizarEvolucao(veiculos, lancamentos, atual) {
    const quadro = Array.from({ length: 6 }, (_, indice) => {
      const referencia = periodos(mes, indice - 5).mes;
      return { referencia, ...totais(resumoFrota(veiculos, lancamentos, referencia).flatMap(({ linhas }) => linhas)) };
    });
    const max = Math.max(1, ...quadro.flatMap(({ entrada, despesa }) => [Math.abs(entrada), Math.abs(despesa)]));
    el("frota-evolucao-contexto").textContent = atual ? "Últimos seis meses do veículo selecionado" : "Últimos seis meses de toda a frota";
    el("frota-grafico").replaceChildren(...quadro.map((grupo) => {
      const coluna = criar("div", "frota-grafico-mes");
      const barras = criar("div", "frota-barras");
      barras.setAttribute("aria-hidden", "true");
      const legenda = criar("div", "frota-grafico-valores");
      for (const [tipo, rotulo, classe] of series) {
        const valor = grupo[tipo];
        const barra = criar("span", tipo);
        barra.style.height = (Math.abs(valor) * 100 / max) + "%";
        barras.append(barra);
        const texto = criar("span", classe, moeda(valor).replace(/\s/g, " "));
        texto.setAttribute("aria-label", rotulo + " " + moeda(valor));
        legenda.append(texto);
      }
      coluna.append(barras, criar("strong", "", mesNome(grupo.referencia)), legenda);
      return coluna;
    }));
  }

  function renderizarRanking(quadros) {
    for (const [tipo, , classe] of series) {
      const ranking = quadros.filter((item) => item[tipo] > 0).sort((a, b) => b[tipo] - a[tipo]).slice(0, 5);
      const lista = el("frota-ranking-" + tipo);
      lista.replaceChildren(...ranking.map((item) => {
        const linha = criar("li");
        linha.append(botaoVeiculo(item.veiculo), criar("strong", classe, moeda(item[tipo])));
        return linha;
      }));
      if (!ranking.length) lista.append(criar("li", "muted", "Sem movimentação no mês."));
    }
  }

  function renderizarPerfil(veiculo) {
    el("frota-perfil-nome").textContent = nomeVeiculo(veiculo);
    el("frota-perfil-modelo").textContent = [veiculo.marca, veiculo.nome, veiculo.ano, veiculo.arquivado ? "Arquivado" : ""].filter(Boolean).join(" · ");
    el("frota-perfil-dados").replaceChildren(...["cor", "combustivel", "quilometragem", "observacoes"]
      .filter((chave) => veiculo[chave]).map((chave) => {
        const linha = criar("div");
        const valor = chave === "quilometragem" ? Number(veiculo[chave]).toLocaleString("pt-BR") + " km" : veiculo[chave];
        linha.append(criar("dt", "", campos[chave]), criar("dd", "", valor));
        return linha;
      }));
  }

  function renderizarLancamentos(quadros, atual) {
    const itens = quadros.flatMap(({ veiculo, linhas }) => linhas.map((item) => ({ item, veiculo })))
      .sort((a, b) => b.item.dia.localeCompare(a.item.dia) || a.item.descricao.localeCompare(b.item.descricao, "pt-BR"));
    el("frota-recentes-titulo").textContent = atual ? "Lançamentos do veículo" : "Últimos lançamentos";
    const selecionados = atual ? itens : itens.slice(0, 8);
    el("frota-recentes-contexto").textContent = selecionados.length < itens.length
      ? "Últimos " + selecionados.length + " de " + itens.length + " movimentos confirmados no mês"
      : "Movimentos confirmados no mês selecionado";
    el("frota-lancamentos").replaceChildren(...(selecionados.length ? selecionados.map(({ item, veiculo }) => {
      const linha = criar("div", "config-item frota-movimento");
      const info = criar("div");
      const meta = [dataCurta(item.dia), !atual && nomeVeiculo(veiculo)].filter(Boolean).join(" · ");
      info.append(criar("strong", "", descricaoLinha(item)), criar("small", "muted", meta));
      const saida = item.tipo === "despesa" && !item.estornoDe;
      const valor = criar("strong", saida ? "value-out" : "value-in", (saida ? "− " : "+ ") + moeda(item.centavos));
      const botao = criar("button", "btn btn-outline-secondary btn-sm", "Editar");
      botao.type = "button";
      botao.addEventListener("click", () => editar({ ...item, daFrota: true }));
      linha.append(info, valor, botao);
      return linha;
    }) : [criar("p", "muted", "Nenhum lançamento confirmado no mês selecionado.")]));
  }

  function renderizar(referencia) {
    mes = referencia;
    const { config, lancamentos } = estado();
    const pronto = conectado() && config.frota;
    const impressao = JSON.stringify([pronto, mes, campo.value, config.veiculos, lancamentos.filter((item) => item.veiculoId)]);
    if (assinatura === impressao) return;
    assinatura = impressao;
    const veiculos = [...config.veiculos].sort((a, b) => Number(a.arquivado) - Number(b.arquivado) || nomeVeiculo(a).localeCompare(nomeVeiculo(b), "pt-BR"));
    const opcoes = JSON.stringify(veiculos);
    if (veiculosAnteriores !== opcoes) {
      const id = campo.value;
      veiculosAnteriores = opcoes;
      campo.replaceChildren(new Option("Todos os veículos", ""), ...veiculos.map((item) =>
        new Option(nomeVeiculo(item) + (item.arquivado ? " (arquivado)" : ""), item.id)));
      if (veiculos.some((item) => item.id === id)) campo.value = id;
    }
    const atual = selecionado();
    const existem = pronto && veiculos.length > 0;
    campo.disabled = !existem;
    el("frota-novo").disabled = !pronto;
    el("frota-editar").hidden = !existem || !atual;
    for (const [tipo] of series) el("frota-" + tipo).disabled = !existem || (atual ? atual.arquivado : !veiculos.some((item) => !item.arquivado));
    el("frota-conteudo").hidden = !existem;
    el("frota-vazio").hidden = existem;
    el("frota-vazio").textContent = pronto ? "Cadastre o primeiro veículo para começar." : "Conecte-se à planilha para acessar a frota.";
    if (!existem) return;

    const escopo = atual ? [atual] : veiculos;
    const quadros = resumoFrota(escopo, lancamentos, mes);
    const soma = totais(quadros.flatMap(({ linhas }) => linhas));
    el("frota-entradas").textContent = moeda(soma.entrada);
    el("frota-despesas").textContent = moeda(soma.despesa);
    el("frota-resultado").textContent = moeda(soma.saldo);
    el("frota-resultado").className = classeLucro(soma.saldo);
    el("frota-lucro-titulo").textContent = atual ? "Lucro do veículo" : "Lucro total da frota";
    el("frota-quadro").hidden = Boolean(atual);
    el("frota-ranking").hidden = Boolean(atual);
    el("frota-perfil").hidden = !atual;
    if (atual) renderizarPerfil(atual);
    else {
      renderizarRanking(quadros);
      el("frota-linhas").replaceChildren(...quadros.map(({ veiculo, entrada, despesa, saldo }) => {
        const linha = criar("tr");
        const titulo = criar("th");
        titulo.scope = "row";
        titulo.append(botaoVeiculo(veiculo));
        if (veiculo.arquivado) titulo.append(criar("small", "muted", "Arquivado"));
        linha.append(titulo, criar("td", "value-in", moeda(entrada)), criar("td", "value-out", moeda(despesa)),
          criar("td", classeLucro(saldo), moeda(saldo)));
        return linha;
      }));
    }
    renderizarEvolucao(escopo, lancamentos, atual);
    renderizarLancamentos(quadros, atual);
  }

  campo.addEventListener("change", () => renderizar(mes));
  return renderizar;
}
