import { lerValor, normalizar } from "./frase.mjs";
import { colorirBanco, coresDoBanco } from "./cores-banco.mjs";
import { dataCurta, faturaComVencimento, faturaDe, mesNome, moeda, periodos } from "./recursos.mjs";

export const chaveBanco = (nome) => normalizar(nome || "").trim().replace(/\s+/g, " ");

export function contasDisponiveis(config) {
  const contas = new Map(config.cartoes.map((item) => [chaveBanco(item.banco), { ...item, credito: true }]));
  for (const item of config.bancos || []) contas.set(chaveBanco(item.banco), item);
  return [...contas.values()].sort((a, b) => a.banco.localeCompare(b.banco, "pt-BR"));
}

const fluxo = (item) => item.tipo === "entrada" ? item.centavos : -item.centavos;
const pertence = (item, conta) => item.revisado && chaveBanco(item.banco) === chaveBanco(conta.banco);
const movimentoConta = (item) => item.quitacao || item.meio !== "credito";
const janelaDaConta = (conta, linhas, fim) => linhas.filter((item) =>
  pertence(item, conta) && item.dia >= conta.dataSaldo && item.dia <= fim);

export function saldoConta(conta, linhas, fim) {
  if (!conta.dataSaldo || conta.dataSaldo > fim) return null;
  return conta.saldoInicial + janelaDaConta(conta, linhas, fim)
    .filter(movimentoConta).reduce((saldo, item) => saldo + fluxo(item), 0);
}

export function saldoTransportado(contas, linhas, inicio, fim, banco = "") {
  const selecao = chaveBanco(banco);
  const referencias = new Map(contas.filter((conta) => conta.dataSaldo && conta.dataSaldo <= fim &&
    (!selecao || chaveBanco(conta.banco) === selecao)).map((conta) => [chaveBanco(conta.banco), conta]));
  const inicial = [...referencias.values()].reduce((soma, conta) => soma + conta.saldoInicial, 0);
  let anterior = 0;
  let ajuste = 0;
  for (const item of linhas) {
    if (!item.revisado || item.quitacao || item.dia > fim) continue;
    const chave = chaveBanco(item.banco);
    if (selecao && chave !== selecao) continue;
    const referencia = referencias.get(chave)?.dataSaldo;
    if (referencia && item.dia < referencia) {
      // O saldo informado no meio do período já contém esses movimentos.
      if (item.dia >= inicio) ajuste -= fluxo(item);
    } else if (item.dia < inicio) {
      anterior += fluxo(item);
    }
  }
  return { inicial, anterior, ajuste, total: inicial + anterior + ajuste };
}

export function posicaoCartao(conta, linhas, dataAtual) {
  const itens = linhas.filter((item) => pertence(item, conta) && (item.meio === "credito" || item.quitacao));
  const inicioGrupo = new Map();
  for (const item of itens) {
    if (item.grupo && (!inicioGrupo.has(item.grupo) || item.dia < inicioGrupo.get(item.grupo))) {
      inicioGrupo.set(item.grupo, item.dia);
    }
  }
  const faturas = new Map();
  const referencia = conta.usadoInicial != null && conta.dataCredito && conta.dataCredito <= dataAtual ? conta.dataCredito : "";
  let semDistribuir = referencia ? conta.usadoInicial : 0;
  for (const { mes, centavos } of referencia ? conta.faturasIniciais || [] : []) {
    const prazo = faturaComVencimento(mes, conta);
    faturas.set(prazo.competencia, { ...prazo, chave: prazo.competencia, total: centavos, inicial: centavos, pago: 0 });
    semDistribuir = Math.max(0, semDistribuir - centavos);
  }
  const eventos = itens
    .map((item) => ({ item, data: inicioGrupo.get(item.grupo) || item.dia }))
    .filter(({ data }) => data <= dataAtual && (!referencia || data >= referencia))
    .sort((a, b) => a.data.localeCompare(b.data) || Number(Boolean(a.item.quitacao)) - Number(Boolean(b.item.quitacao)));
  for (const { item } of eventos) {
    if (item.quitacao) {
      let pagamento = item.centavos;
      const competencia = faturaDe(item.dia, conta).competencia;
      const historico = item.faturaAlvo === "abertura";
      if (historico) {
        const aplicado = Math.min(pagamento, semDistribuir);
        semDistribuir -= aplicado;
        pagamento -= aplicado;
      }
      const destinos = item.faturaAlvo && !historico ? [faturas.get(item.faturaAlvo)].filter(Boolean) :
        [...faturas.values()].filter((fatura) => historico ? fatura.inicial : fatura.competencia <= competencia)
          .sort((a, b) => a.vencimento.localeCompare(b.vencimento));
      for (const fatura of destinos) {
        if (!pagamento) break;
        const teto = historico ? Math.min(fatura.inicial, fatura.total) : fatura.total;
        const aplicado = Math.min(pagamento, Math.max(0, teto - fatura.pago));
        fatura.pago += aplicado;
        pagamento -= aplicado;
      }
      if (!item.faturaAlvo) semDistribuir -= Math.min(pagamento, semDistribuir);
    } else {
      const prazo = faturaDe(item.dia, conta);
      const fatura = faturas.get(prazo.competencia) || { ...prazo, chave: prazo.competencia, total: 0, pago: 0 };
      fatura.total -= fluxo(item);
      faturas.set(prazo.competencia, fatura);
    }
  }
  const lista = [...faturas.values()].sort((a, b) => a.vencimento.localeCompare(b.vencimento))
    .map((item) => ({ ...item, aberto: Math.max(0, item.total - item.pago) }));
  const inicialEmAberto = lista.reduce((saldo, item) =>
    saldo + Math.max(0, Math.min(item.inicial || 0, item.total) - item.pago), semDistribuir);
  return { faturas: lista, semDistribuir, inicialEmAberto,
    usado: lista.reduce((soma, item) => soma + item.aberto, semDistribuir) };
}

export function montarBancos({ el, criar, estado, formulario, atualizaConfig, editar, hoje, dialogo, mensagem }) {
  let nomeEmEdicao = "";
  let coresEscolhidas = {};
  const campos = ["limite", "fechamento", "vencimento"];
  const campo = (nome) => el("conta-" + nome);
  const valor = (centavos) => centavos == null ? "" : (centavos / 100).toFixed(2).replace(".", ",");

  function previaCores() {
    const banco = campo("nome").value;
    const cores = coresDoBanco(banco, coresEscolhidas);
    campo("cor-nome").value = cores.nome;
    campo("cor-fundo").value = cores.fundo;
    campo("previa-nome").textContent = banco.trim() || "Seu banco";
    colorirBanco(campo("previa-cor"), banco, coresEscolhidas, true);
    campo("restaurar-cores").disabled = Object.keys(coresEscolhidas).length === 0;
  }

  function mostrarCartao() {
    const ativo = campo("credito").checked;
    campo("cartao").hidden = !ativo;
    for (const nome of campos) campo(nome).required = ativo;
    if (!ativo) campo("credito-data").required = false;
    previaCartao();
  }

  function contaSalva() {
    return contasDisponiveis(estado().config).find((item) => chaveBanco(item.banco) === chaveBanco(nomeEmEdicao));
  }

  function temFaturasSalvas(conta) {
    return conta?.credito && (conta.faturasIniciais?.length > 0 || conta.usadoInicial > 0);
  }

  const avisoFaturas = "Este cartão tem faturas cadastradas ou limite usado inicial. Remova esses dados e salve com o crédito ativo antes de desmarcar.";

  function avisarCredito(texto = "") {
    campo("credito-aviso").textContent = texto;
    campo("credito-aviso").hidden = !texto;
  }

  async function alterarCredito() {
    avisarCredito();
    const conta = contaSalva();
    if (!campo("credito").checked && (temFaturasSalvas(conta) || campo("faturas").children.length)) {
      campo("credito").checked = true;
      avisarCredito(avisoFaturas);
    } else if (!campo("credito").checked && conta?.credito) {
      campo("credito").checked = true;
      const confirmar = await dialogo("Desmarcar cartão de crédito de " + conta.banco + "?",
        "O cartão sairá da Central de faturas quando você salvar. Os lançamentos de crédito já registrados continuarão no histórico.",
        [], "Desmarcar cartão", true);
      campo("credito").checked = !confirmar;
    }
    mostrarCartao();
  }

  function lerCartao() {
    const jaUsado = campo("usado").value.trim();
    const mensal = campo("faturas-mensais").checked;
    const faturasIniciais = mensal ? [...campo("faturas").children].map((linha) => ({
      mes: linha.querySelector('input[type="month"]').value,
      centavos: lerValor(linha.querySelector('input[inputmode="decimal"]').value)
    })) : [];
    const soma = faturasIniciais.reduce((total, { centavos }) => total + (centavos || 0), 0);
    return {
      banco: campo("nome").value.trim(),
      limite: lerValor(campo("limite").value),
      fechamento: campo("fechamento").valueAsNumber,
      vencimento: campo("vencimento").valueAsNumber,
      usadoInicial: jaUsado ? lerValor(jaUsado) : mensal ? soma : null,
      dataCredito: jaUsado || mensal ? campo("credito-data").value : "",
      faturasIniciais
    };
  }

  function previaCartao() {
    if (!campo("credito").checked) return;
    const conta = lerCartao();
    const mensal = campo("faturas-mensais").checked;
    campo("credito-data").required = mensal || Boolean(campo("usado").value.trim());
    campo("distribuicao").hidden = !mensal;
    const faturasValidas = conta.faturasIniciais.filter(({ mes, centavos }) => mes && centavos > 0);
    const distribuido = faturasValidas.reduce((total, fatura) => total + fatura.centavos, 0);
    const restante = (conta.usadoInicial ?? 0) - distribuido;
    campo("total-faturas").textContent = "Distribuído " + moeda(distribuido) + " · " +
      (restante < 0 ? "Excede o valor informado em " + moeda(-restante) : "Sem vencimento " + moeda(restante));
    conta.faturasIniciais = restante < 0 ? [] : faturasValidas;
    const calendario = [conta.fechamento, conta.vencimento].every((dia) => Number.isInteger(dia) && dia >= 1 && dia <= 31);
    const usado = calendario && conta.banco ? posicaoCartao(conta, estado().lancamentos, hoje()).usado : conta.usadoInicial;
    campo("previa-usado").textContent = usado == null ? "—" : moeda(usado);
    campo("previa-disponivel").textContent = usado == null || conta.limite == null ? "—" : moeda(conta.limite - usado);
  }

  function adicionarFatura({ mes, centavos } = {}) {
    const linha = criar("div", "fatura-inicial-campos");
    const mesLabel = criar("label", "", "Mês do vencimento");
    const mesInput = criar("input", "form-control");
    mesInput.type = "month";
    mesInput.min = "1900-01";
    mesInput.value = mes || "";
    mesLabel.append(mesInput);
    const valorLabel = criar("label", "", "Valor da fatura (R$)");
    const valorInput = criar("input", "form-control");
    valorInput.inputMode = "decimal";
    valorInput.maxLength = 17;
    valorInput.value = valor(centavos);
    valorLabel.append(valorInput);
    const remover = botao("Remover", () => { linha.remove(); previaCartao(); });
    remover.setAttribute("aria-label", "Remover fatura da distribuição");
    linha.append(mesLabel, valorLabel, remover);
    campo("faturas").append(linha);
  }

  function formularioBanco(conta = {}) {
    el("banco-form").reset();
    nomeEmEdicao = conta.banco || "";
    coresEscolhidas = { ...conta.cores };
    campo("nome").value = nomeEmEdicao;
    campo("nome").readOnly = Boolean(nomeEmEdicao);
    el("banco-titulo").textContent = nomeEmEdicao ? "Editar " + nomeEmEdicao : "Cadastrar banco";
    campo("cancelar").hidden = !nomeEmEdicao;
    campo("saldo").value = valor(conta.saldoInicial);
    campo("data").value = conta.dataSaldo || hoje();
    campo("credito").checked = Boolean(conta.credito);
    campo("limite").value = valor(conta.limite);
    const somaFaturas = (conta.faturasIniciais || []).reduce((total, { centavos }) => total + centavos, 0);
    campo("usado").value = somaFaturas > 0 && somaFaturas === conta.usadoInicial ? "" : valor(conta.usadoInicial);
    campo("credito-data").value = conta.dataCredito || hoje();
    campo("faturas-mensais").checked = Boolean(conta.usadoInicial > 0 || conta.faturasIniciais?.length);
    campo("faturas").replaceChildren();
    for (const fatura of conta.faturasIniciais || []) adicionarFatura(fatura);
    campo("fechamento").value = conta.fechamento || "";
    campo("vencimento").value = conta.vencimento || "";
    campo("erro").hidden = true;
    avisarCredito();
    previaCores();
    mostrarCartao();
  }

  campo("cancelar").addEventListener("click", () => formularioBanco());
  campo("nome").addEventListener("input", previaCores);
  for (const chave of ["nome", "fundo"]) {
    const entrada = campo("cor-" + chave);
    const aplicarCor = () => {
      coresEscolhidas[chave] = entrada.value;
      previaCores();
    };
    entrada.addEventListener("input", aplicarCor);
    entrada.addEventListener("change", aplicarCor);
  }
  campo("restaurar-cores").addEventListener("click", () => {
    coresEscolhidas = {};
    previaCores();
  });
  campo("credito").addEventListener("change", alterarCredito);
  campo("faturas-mensais").addEventListener("change", () => {
    if (!campo("faturas-mensais").checked && campo("faturas").children.length) {
      campo("faturas-mensais").checked = true;
      avisarCredito("Remova as faturas uma a uma antes de desativar a distribuição mensal.");
    } else {
      avisarCredito();
    }
    previaCartao();
  });
  for (const nome of ["nome", ...campos, "usado", "credito-data"]) campo(nome).addEventListener("input", previaCartao);
  campo("faturas").addEventListener("input", previaCartao);
  campo("adicionar-fatura").addEventListener("click", () => {
    if (campo("faturas").children.length >= 48) return;
    adicionarFatura();
    campo("faturas").lastElementChild.querySelector("input").focus();
  });
  formulario("banco-form", async () => {
    campo("erro").hidden = true;
    try {
      const banco = campo("nome").value.trim().replace(/\s+/g, " ");
      const dataSaldo = campo("data").value;
      const texto = campo("saldo").value.trim().replace(/^−/, "-");
      const saldo = lerValor(texto.replace(/^[-+]\s*/, ""));
      if (!banco || !dataSaldo || saldo === null) throw new Error("Confira o nome, a data e o saldo inicial.");
      const credito = campo("credito").checked;
      if (!credito && temFaturasSalvas(contaSalva())) throw new Error(avisoFaturas);
      if (!nomeEmEdicao && contasDisponiveis(estado().config).some((item) => item.arquivado && chaveBanco(item.banco) === chaveBanco(banco))) {
        throw new Error("Este banco está em Bancos excluídos. Restaure o cadastro para voltar a usá-lo.");
      }
      const dadosCartao = lerCartao();
      const limite = credito ? dadosCartao.limite : null;
      if (credito && limite === null) throw new Error("Informe o limite do cartão em reais.");
      const conta = { banco, dataSaldo, saldoInicial: texto.startsWith("-") ? -saldo : saldo, credito, limite,
        cores: Object.keys(coresEscolhidas).length ? { ...coresEscolhidas } : null };
      if (credito) {
        if (campo("usado").value.trim() && dadosCartao.usadoInicial === null) {
          throw new Error("Confira o valor já usado no cartão.");
        }
        const faturas = dadosCartao.faturasIniciais;
        if (campo("faturas-mensais").checked && !faturas.length && !campo("usado").value.trim()) {
          throw new Error("Adicione pelo menos uma fatura ou desmarque a opção mês a mês.");
        }
        if (faturas.some(({ mes, centavos }) => !mes || !centavos) ||
            new Set(faturas.map(({ mes }) => mes)).size !== faturas.length) {
          throw new Error("Informe um mês e um valor positivo por fatura, sem repetir o mês.");
        }
        if (faturas.reduce((total, { centavos }) => total + centavos, 0) > (dadosCartao.usadoInicial ?? 0)) {
          throw new Error("A soma das faturas ultrapassa o limite já usado informado.");
        }
        Object.assign(conta, { ...dadosCartao, banco });
      }
      await atualizaConfig("bancos", (itens) => {
        if (!nomeEmEdicao && itens.some((item) => chaveBanco(item.banco) === chaveBanco(banco))) {
          throw new Error("Este banco já está cadastrado. Abra Editar na conta.");
        }
        return [...itens.filter((item) => chaveBanco(item.banco) !== chaveBanco(banco)), conta];
      });
      formularioBanco();
    } catch (erro) {
      campo("erro").textContent = erro.message;
      campo("erro").hidden = false;
    }
  });
  formularioBanco();

  function botao(texto, acao) {
    const item = criar("button", "btn btn-sm btn-outline-secondary", texto);
    item.type = "button";
    item.addEventListener("click", async () => {
      try { await acao(); } catch (erro) { mensagem(erro.message, true); }
    });
    return item;
  }

  function metrica(rotulo, texto) {
    const item = criar("div");
    item.append(criar("dt", "muted", rotulo), criar("dd", "", texto));
    return item;
  }

  function situacaoFatura(fatura, ciclo, atual) {
    if (!fatura.aberto) return "Quitada";
    if (fatura.vencimento < atual) return "Vencida";
    if (fatura.competencia < ciclo) return "Fechada";
    return fatura.competencia === ciclo ? "Em formação" : "Futura";
  }

  function linhaFatura(conta, fatura, ciclo, atual) {
    const linha = criar("div", "fatura-linha");
    const nome = mesNome(fatura.vencimento.slice(0, 7), true);
    linha.append(criar("strong", "", nome + " · " + situacaoFatura(fatura, ciclo, atual)),
      criar("small", "muted", "Vence em " + dataCurta(fatura.vencimento) + " · Total " + moeda(fatura.total) +
        " · Em aberto " + moeda(fatura.aberto)));
    if (fatura.aberto && !conta.arquivado) linha.append(botao("Registrar pagamento", () => editar({
      banco: conta.banco, meio: "transferencia", quitacao: true, centavos: fatura.aberto,
      faturaAlvo: fatura.chave, descricao: "Pagamento de fatura", dia: atual
    })));
    return linha;
  }

  function renderizarFaturas() {
    const { config, lancamentos } = estado();
    const atual = hoje();
    const filtro = el("faturas-filtro").value;
    const cartoes = contasDisponiveis(config).filter((conta) => conta.credito).map((conta) => {
      const posicao = posicaoCartao(conta, lancamentos, atual);
      const ciclo = faturaDe(atual, conta).competencia;
      const fechadas = posicao.faturas.filter((item) => item.aberto && item.competencia < ciclo);
      return { conta, posicao, ciclo, fechadas };
    });
    const fechadas = cartoes.flatMap((item) => item.fechadas);
    const proxima = fechadas.map((fatura) => fatura.vencimento).filter((data) => data >= atual).sort()[0];
    el("faturas-fechadas").textContent = moeda(fechadas.reduce((total, item) => total + item.aberto, 0));
    el("faturas-usado").textContent = moeda(cartoes.reduce((total, item) => total + item.posicao.usado, 0));
    el("faturas-proxima").textContent = proxima ? dataCurta(proxima) : "—";
    const paineis = [];
    for (const { conta, posicao, ciclo, fechadas } of cartoes) {
      if (conta.arquivado && !posicao.usado && filtro !== "quitadas") continue;
      const lista = filtro === "fechadas" ? fechadas : posicao.faturas.filter((item) =>
        filtro === "quitadas" ? !item.aberto && item.pago > 0 : item.aberto);
      const cartao = criar("article", "panel banco-card");
      colorirBanco(cartao, conta.banco, conta.cores);
      const cab = criar("div", "panel-head");
      cab.append(criar("h2", "banco-nome", conta.banco), criar("small", "muted", conta.arquivado ? "Banco excluído" : ""));
      const metricas = criar("dl", "banco-metricas");
      metricas.append(metrica("Limite usado", moeda(posicao.usado)),
        metrica("Fechadas a pagar", moeda(fechadas.reduce((total, item) => total + item.aberto, 0))));
      const detalhe = criar("div", "central-cartao-lista");
      for (const fatura of lista) detalhe.append(linhaFatura(conta, fatura, ciclo, atual));
      if (!lista.length) detalhe.append(criar("p", "muted", "Nenhuma fatura neste filtro."));
      if (posicao.semDistribuir) detalhe.append(criar("p", "muted fatura-sem-vencimento",
        moeda(posicao.semDistribuir) + " de limite usado sem vencimento informado."));
      cartao.append(cab, metricas, detalhe);
      paineis.push(cartao);
    }
    el("faturas-bancos").replaceChildren(...(paineis.length ? paineis : [criar("p", "muted", "Cadastre um cartão em Bancos para acompanhar as faturas.")]));
  }

  el("faturas-filtro").addEventListener("change", renderizarFaturas);
  async function alternarArquivo(conta, posicao) {
    const registrar = conta.arquivado;
    if (!registrar) {
      const total = estado().lancamentos.filter((item) => chaveBanco(item.banco) === chaveBanco(conta.banco)).length;
      const abertas = posicao?.faturas.filter((item) => item.aberto).length || 0;
      const detalhes = [
        total + (total === 1 ? " lançamento vinculado" : " lançamentos vinculados"),
        abertas + (abertas === 1 ? " fatura com valor em aberto" : " faturas com valor em aberto")
      ];
      if (posicao) detalhes.push("Limite usado " + moeda(posicao.usado));
      if (!await dialogo("Tem certeza que quer excluir " + conta.banco + "?",
        "O banco sairá da lista de novos lançamentos. Faturas, lançamentos e saldos anteriores ficam disponíveis no histórico.",
        detalhes, "Excluir banco", true)) return;
    }
    const mesmaConta = (item) => chaveBanco(item.banco) === chaveBanco(conta.banco);
    const chave = estado().config.bancos.some(mesmaConta) ? "bancos" : "cartoes";
    await atualizaConfig(chave, (itens) => itens.map((item) => mesmaConta(item) ? { ...item, arquivado: !registrar } : item));
    mensagem(registrar ? "Banco restaurado." : "Banco excluído da lista de contas ativas.");
  }

  function simular(conta, usado, anterior) {
    const caixa = criar("details", "simulador-cartao");
    const rotulo = criar("label", "", "Valor da compra (R$)");
    const entrada = criar("input", "form-control");
    entrada.inputMode = "decimal";
    entrada.maxLength = 17;
    entrada.placeholder = "0,00";
    entrada.value = anterior?.valor || "";
    const resultado = criar("output", "muted");
    const calcular = () => {
      const valor = lerValor(entrada.value);
      const depois = conta.limite - usado - valor;
      const vencimento = dataCurta(faturaDe(hoje(), conta).vencimento);
      resultado.textContent = valor ? (depois < 0 ? "Excederia o limite em " + moeda(-depois) :
        "Restaria " + moeda(depois) + " de limite") + " · Primeira fatura vence em " + vencimento :
        "Veja o impacto no limite sem registrar a compra.";
    };
    rotulo.append(entrada);
    caixa.append(criar("summary", "", "Simular compra"), rotulo, resultado);
    caixa.open = Boolean(anterior?.aberto);
    entrada.addEventListener("input", calcular);
    calcular();
    return caixa;
  }

  function renderizarBancos(mes) {
    const { config, lancamentos } = estado();
    const atual = hoje();
    const { inicio, fim } = periodos(mes);
    const contas = contasDisponiveis(config);
    previaCartao();
    const abertas = new Set([...el("painel-bancos").querySelectorAll(".banco-faturas[open]")].map((item) => item.dataset.conta));
    const simuladores = new Map([...el("contas").querySelectorAll(".simulador-cartao")].map((item) =>
      [item.closest("article").dataset.conta, { aberto: item.open, valor: item.querySelector("input").value }]));
    const ativas = [];
    const excluidas = [];
    for (const conta of contas) {
      const cartao = criar("article", "panel banco-card");
      colorirBanco(cartao, conta.banco, conta.cores);
      cartao.dataset.conta = chaveBanco(conta.banco);
      const cab = criar("div", "panel-head");
      const posicao = conta.credito ? posicaoCartao(conta, lancamentos, atual) : null;
      const acoes = criar("div", "banco-card-acoes");
      if (!conta.arquivado) acoes.append(botao("Editar", () => {
        formularioBanco(conta);
        campo("saldo").focus();
        el("banco-form").scrollIntoView({ block: "nearest" });
      }));
      acoes.append(botao(conta.arquivado ? "Restaurar banco" : "Excluir banco", () => alternarArquivo(conta, posicao)));
      cab.append(criar("h2", "banco-nome", conta.banco), acoes);
      const saldo = saldoConta(conta, lancamentos, atual);
      const fechamentoMes = saldoConta(conta, lancamentos, fim);
      const movimentos = lancamentos.filter((item) => pertence(item, conta) && movimentoConta(item) &&
        item.dia >= inicio && item.dia <= fim);
      const quantia = (tipo) => moeda(movimentos.filter((item) => item.tipo === tipo).reduce((soma, item) => soma + item.centavos, 0));
      const metricas = criar("dl", "banco-metricas");
      metricas.append(
        metrica("Saldo em conta hoje", saldo === null ? "—" : moeda(saldo)),
        metrica("Saldo no fim do mês", fechamentoMes === null ? "—" : moeda(fechamentoMes)),
        metrica("Créditos em conta no mês", quantia("entrada")),
        metrica("Débitos em conta no mês", quantia("despesa"))
      );
      cartao.append(cab, metricas);
      if (posicao) {
        const { faturas, usado, semDistribuir } = posicao;
        const datas = "Fecha no dia " + conta.fechamento + " · vence no dia " + conta.vencimento;
        const limite = criar("dl", "banco-metricas limite-cartao");
        limite.append(metrica("Limite total", conta.limite == null ? "—" : moeda(conta.limite)),
          metrica("Limite usado", moeda(usado)),
          metrica("Limite disponível", conta.limite == null ? "—" : moeda(conta.limite - usado)));
        const detalhe = criar("details", "banco-faturas");
        detalhe.dataset.conta = chaveBanco(conta.banco);
        detalhe.open = abertas.has(detalhe.dataset.conta);
        detalhe.append(criar("summary", "", "Faturas"), criar("p", "muted", datas));
        const visiveis = faturas.filter((item) => item.aberto || item.vencimento.slice(0, 7) === mes);
        if (semDistribuir) detalhe.append(criar("p", "muted fatura-sem-vencimento",
          moeda(semDistribuir) + " de limite usado sem vencimento informado. Edite o banco para distribuir por fatura."));
        if (!visiveis.length && !semDistribuir) detalhe.append(criar("p", "muted", "Nenhuma fatura em aberto ou com vencimento neste mês."));
        const ciclo = faturaDe(atual, conta).competencia;
        for (const fatura of visiveis) detalhe.append(linhaFatura(conta, fatura, ciclo, atual));
        cartao.append(limite);
        if (conta.limite > 0) {
          const uso = criar("div", "uso-cartao");
          const barra = criar("progress");
          barra.max = conta.limite;
          barra.value = Math.min(usado, conta.limite);
          barra.setAttribute("aria-label", "Uso do limite de " + conta.banco);
          uso.append(barra, criar("span", "muted", new Intl.NumberFormat("pt-BR", { style: "percent", maximumFractionDigits: 1 })
            .format(usado / conta.limite) + " do limite usado"));
          cartao.append(uso);
        }
        cartao.append(detalhe);
        if (conta.limite != null && !conta.arquivado) cartao.append(simular(conta, usado, simuladores.get(cartao.dataset.conta)));
      } else {
        cartao.append(criar("p", "muted sem-cartao", "Sem cartão de crédito cadastrado"));
      }
      (conta.arquivado ? excluidas : ativas).push(cartao);
    }
    el("contas").replaceChildren(...ativas);
    el("contas-excluidas").replaceChildren(...excluidas);
    el("bancos-excluidos").hidden = !excluidas.length;
    if (!ativas.length) el("contas").append(criar("p", "muted", "Cadastre um banco para acompanhar o saldo e as faturas."));
  }
  return { renderizarBancos, renderizarFaturas };
}
