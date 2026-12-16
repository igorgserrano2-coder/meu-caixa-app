import { cartoesDoBanco, contasDisponiveis } from "./bancos.mjs";
import { meios } from "./frase.mjs";
import { baixarTabelaCSV } from "./relatorios.mjs";
import { dataCurta, descricaoLinha, mesNome, moeda, novoId, periodos, tipos, totais } from "./recursos.mjs";

const campos = {
  nome: "Modelo", placa: "Placa", marca: "Marca", apelido: "Apelido", ano: "Ano",
  cor: "Cor", combustivel: "Combustível", quilometragem: "Quilometragem", observacoes: "Observações"
};
const series = [["entrada", "Entradas", "value-in"], ["despesa", "Despesas", "value-out"]];
const classeLucro = (valor) => valor < 0 ? "value-out" : valor > 0 ? "value-in" : "";

export const nomeVeiculo = ({ nome, apelido, placa }) => [apelido || nome, placa].filter(Boolean).join(" · ");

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

export function montarFrota({ el, criar, estado, atualizaConfig, dialogo, hoje, conectado, api, lerValor, atualizar, atualizaLinha, mensagem }) {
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

  const movModal = el("frota-movimento-dialogo");
  const movForm = el("frota-movimento-form");
  const envioForm = el("frota-envio-dados");
  const dadosMov = el("frota-movimento-dados");
  const movErro = el("frota-movimento-erro");
  const gravarMov = el("frota-movimento-salvar");
  const excluirMov = el("frota-movimento-excluir");
  const meioEnvio = el("frota-envio-meio");
  const bancoEnvio = el("frota-envio-banco");
  const cartaoEnvio = el("frota-envio-cartao");
  let movimento;
  let enviando = false;
  let ocupada = false;
  let bancos = [];

  function opcoes(campo, pares, inicial) {
    campo.replaceChildren(new Option(inicial, ""), ...pares.map(([id, nome]) => new Option(nome, id)));
  }

  function ajustarEnvio() {
    const foiDinheiro = meioEnvio.value === "dinheiro";
    const anterior = bancoEnvio.value;
    const credito = meioEnvio.value === "credito";
    const contas = credito ? bancos.filter((conta) => conta.credito) : bancos;
    opcoes(bancoEnvio, contas.map(({ banco }) => [banco, banco]), "Selecione a conta");
    bancoEnvio.value = contas.some(({ banco }) => banco === anterior) ? anterior : "";
    const pedeConta = Boolean(meioEnvio.value) && !foiDinheiro;
    bancoEnvio.disabled = !pedeConta;
    bancoEnvio.required = pedeConta;
    el("frota-envio-banco-label").hidden = !pedeConta;
    const conta = contas.find(({ banco }) => banco === bancoEnvio.value);
    const cartoes = credito ? cartoesDoBanco(conta) : [];
    const idAnterior = cartaoEnvio.value;
    cartaoEnvio.replaceChildren(...cartoes.map(({ cartaoId, nomeCartao }) => new Option(nomeCartao || "Cartão principal", cartaoId)));
    if (cartoes.some(({ cartaoId }) => cartaoId === idAnterior)) cartaoEnvio.value = idAnterior;
    cartaoEnvio.disabled = cartoes.length <= 1;
    el("frota-envio-cartao-label").hidden = cartoes.length <= 1;
    el("frota-envio-aviso").textContent = foiDinheiro ? "O movimento será registrado na Carteira." :
      credito ? "A despesa será registrada na fatura do cartão selecionado." :
      bancos.length ? "O movimento será registrado na conta que você escolher." :
      "Cadastre uma conta na aba Bancos para enviar por Pix, débito, boleto ou transferência.";
  }

  function abrirMovimento(item, enviar = false) {
    if (ocupada || movModal.open) return;
    movimento = item;
    enviando = enviar;
    movErro.hidden = true;
    dadosMov.hidden = enviar;
    envioForm.hidden = !enviar;
    for (const controle of dadosMov.querySelectorAll("input,select")) controle.disabled = enviar;
    for (const controle of envioForm.querySelectorAll("input,select")) controle.disabled = !enviar;
    const veiculos = estado().config.veiculos;
    const veiculo = veiculos.find(({ id }) => id === item.veiculoId);
    el("frota-movimento-titulo").textContent = enviar ? "Enviar para o financeiro" :
      (item.versao ? "Editar " : "Nova ") + (item.tipo === "entrada" ? "entrada" : "despesa") + " da frota";
    const info = el("frota-movimento-info");
    info.hidden = !enviar;
    info.textContent = enviar ? descricaoLinha(item) + " · " + moeda(item.centavos) + " · " + nomeVeiculo(veiculo) +
      ". Ao confirmar, o movimento entra nos lançamentos do financeiro principal." : "";
    const seletor = el("frota-movimento-veiculo");
    opcoes(seletor, veiculos.filter((carro) => !carro.arquivado || carro.id === item.veiculoId).map((carro) =>
      [carro.id, nomeVeiculo(carro)]), "Selecione o veículo");
    seletor.value = item.veiculoId || "";
    el("frota-movimento-descricao").value = item.descricao || item.frase || "";
    el("frota-movimento-valor").value = item.centavos ? (item.centavos / 100).toFixed(2).replace(".", ",") : "";
    el("frota-movimento-data").value = item.dia;
    el("frota-movimento-categoria").value = item.categoria || "";
    const data = el("frota-envio-data");
    data.value = hoje();
    data.max = hoje();
    data.required = enviar;
    meioEnvio.required = enviar;
    const entrada = item.tipo === "entrada";
    el("frota-envio-data-label").firstChild.textContent = entrada ? "Data do recebimento" : "Data do pagamento";
    el("frota-envio-meio-label").firstChild.textContent = entrada ? "Forma de recebimento" : "Forma de pagamento";
    bancos = contasDisponiveis(estado().config).filter((conta) => !conta.arquivado);
    if (enviar) {
      const permitidos = ["dinheiro", "pix", "debito", "credito", "boleto", "transferencia"];
      opcoes(meioEnvio, permitidos.filter((meio) => meio !== "credito" || !entrada || item.estornoDe).map((meio) =>
        [meio, meios[meio]]), "Selecione");
      bancoEnvio.replaceChildren();
      cartaoEnvio.replaceChildren();
      ajustarEnvio();
    }
    excluirMov.hidden = enviar || !item.versao;
    gravarMov.textContent = enviar ? "Confirmar envio" : "Salvar na frota";
    movModal.showModal();
  }

  meioEnvio.addEventListener("change", ajustarEnvio);
  bancoEnvio.addEventListener("change", ajustarEnvio);

  async function operarMovimento(acao) {
    if (ocupada) return;
    ocupada = true;
    gravarMov.disabled = true;
    excluirMov.disabled = true;
    movErro.hidden = true;
    try {
      if (!conectado()) throw new Error("Conecte à planilha para salvar.");
      await acao();
      movModal.close();
      await atualizar();
    } catch (falha) {
      movErro.textContent = falha.message;
      movErro.hidden = false;
    } finally {
      ocupada = false;
      gravarMov.disabled = false;
      excluirMov.disabled = false;
    }
  }

  movForm.addEventListener("submit", (evento) => {
    evento.preventDefault();
    operarMovimento(async () => {
      const { id, versao, tipo } = movimento;
      if (enviando) {
        const salvo = await api("frota/" + id + "/enviar", "POST", {
          versao, dia: el("frota-envio-data").value, meio: meioEnvio.value,
          banco: bancoEnvio.disabled ? "" : bancoEnvio.value, cartaoId: cartaoEnvio.value
        });
        atualizaLinha(salvo);
        renderizar(mes);
        mensagem("Movimento enviado ao financeiro.");
        return;
      }
      const descricao = el("frota-movimento-descricao").value.trim();
      const centavos = lerValor(el("frota-movimento-valor").value);
      if (!descricao || !centavos) throw new Error("Informe a descrição e um valor maior que zero.");
      const novo = { ...movimento, id: id || novoId(), tipo, descricao, centavos, revisado: true,
        dia: el("frota-movimento-data").value, categoria: el("frota-movimento-categoria").value.trim(),
        veiculoId: el("frota-movimento-veiculo").value, meio: movimento.meio || "", banco: movimento.banco || "", frase: movimento.frase || "" };
      if (!novo.veiculoId) throw new Error("Selecione o veículo.");
      const salvo = await api(versao ? "lancamentos/" + id : "lancamentos", versao ? "PUT" : "POST", novo);
      atualizaLinha(salvo);
      renderizar(mes);
      mensagem("Movimento salvo na frota.");
    });
  });

  excluirMov.addEventListener("click", async () => {
    if (!await dialogo("Excluir movimento da frota?", descricaoLinha(movimento) + " · " + moeda(movimento.centavos) +
      ". O item poderá ser recuperado no histórico.", [], "Excluir")) return;
    operarMovimento(async () => {
      await api("lancamentos/" + movimento.id, "DELETE", { versao: movimento.versao });
      const dados = estado();
      dados.frotaLancamentos = dados.frotaLancamentos.filter(({ id }) => id !== movimento.id);
      renderizar(mes);
      mensagem("Movimento excluído da frota.");
    });
  });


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
    abrirMovimento({ tipo, dia: hoje(), veiculoId: campo.value });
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

  function movimentosMes(veiculos) {
    const { inicio, fim } = periodos(mes);
    const ids = new Map(veiculos.map((item) => [item.id, item]));
    return estado().frotaLancamentos
      .filter((item) => ids.has(item.veiculoId) && item.dia >= inicio && item.dia <= fim)
      .map((item) => ({ item, veiculo: ids.get(item.veiculoId) }))
      .sort((a, b) => b.item.dia.localeCompare(a.item.dia) || a.item.descricao.localeCompare(b.item.descricao, "pt-BR"));
  }

  function situacao(item) {
    if (item.diaFinanceiro) return "Enviado em " + dataCurta(item.diaFinanceiro);
    if (!item.revisado) return "Pendente de conferência";
    return item.dia > hoje() ? "Agendado na frota" : "Só na frota";
  }

  function renderizarLancamentos(veiculos, atual) {
    const itens = movimentosMes(veiculos);
    el("frota-csv").disabled = !itens.length;
    el("frota-recentes-titulo").textContent = atual ? "Lançamentos do veículo" : "Últimos lançamentos";
    const selecionados = atual ? itens : itens.slice(0, 8);
    el("frota-recentes-contexto").textContent = selecionados.length < itens.length
      ? "Últimos " + selecionados.length + " de " + itens.length + " movimentos no mês"
      : "Movimentos do mês selecionado";
    el("frota-lancamentos").replaceChildren(...(selecionados.length ? selecionados.map(({ item, veiculo }) => {
      const linha = criar("div", "config-item frota-movimento");
      const info = criar("div");
      const meta = [dataCurta(item.dia), !atual && nomeVeiculo(veiculo)].filter(Boolean).join(" · ");
      info.append(criar("strong", "", descricaoLinha(item)), criar("small", "muted", meta),
        criar("small", "muted", situacao(item)));
      const saida = item.tipo === "despesa" && !item.estornoDe;
      const valor = criar("strong", saida ? "value-out" : "value-in", (saida ? "− " : "+ ") + moeda(item.centavos));
      const acoes = criar("div", "frota-acoes frota-movimento-acoes");
      if (!item.diaFinanceiro) {
        const botao = criar("button", "btn btn-outline-secondary btn-sm", "Editar");
        botao.type = "button";
        botao.addEventListener("click", () => abrirMovimento(item));
        acoes.append(botao);
        if (item.revisado && item.dia <= hoje()) {
          const enviar = criar("button", "btn btn-outline-secondary btn-sm", "Enviar para o financeiro");
          enviar.type = "button";
          enviar.addEventListener("click", () => abrirMovimento(item, true));
          acoes.append(enviar);
        }
      }
      linha.append(info, valor, acoes);
      return linha;
    }) : [criar("p", "muted", "Nenhum lançamento no mês selecionado.")]));
  }

  function renderizar(referencia) {
    mes = referencia;
    const { config, frotaLancamentos: lancamentos } = estado();
    const pronto = conectado() && config.frota;
    const impressao = JSON.stringify([pronto, mes, hoje(), campo.value, config.veiculos, lancamentos]);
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
    renderizarLancamentos(escopo, atual);
  }

  el("frota-csv").addEventListener("click", () => {
    const atual = selecionado();
    const veiculos = atual ? [atual] : estado().config.veiculos;
    const movimentos = movimentosMes(veiculos);
    baixarTabelaCSV("frota-" + mes + ".csv", [
      ["Data", "Veículo", "Placa", "Descrição", "Tipo", "Valor (R$)", "Categoria", "Situação", "Data no financeiro", "Meio", "Conta"],
      ...movimentos.map(({ item, veiculo }) => [item.dia, veiculo.apelido || veiculo.nome, veiculo.placa, descricaoLinha(item),
        item.estornoDe ? "Estorno" : tipos[item.tipo], (item.centavos / 100).toFixed(2).replace(".", ","), item.categoria || "",
        situacao(item), item.diaFinanceiro || "", item.diaFinanceiro ? meios[item.meio] : "", item.diaFinanceiro ? item.banco : ""])
    ]);
  });

  campo.addEventListener("change", () => renderizar(mes));
  return renderizar;
}
