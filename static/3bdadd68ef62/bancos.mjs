import { lerValor, normalizar } from "./frase.mjs";
import { lerValorExtrato } from "./conciliacao.mjs";
import { colorirBanco, coresDoBanco } from "./cores-banco.mjs";
import { dataCurta, ehEncargo, ehRendimento, faturaComVencimento, faturaDaCompetencia, faturaDe, mesNome, moeda, naCarteira, novoId, periodos, totais } from "./recursos.mjs";

export const chaveBanco = (nome) => normalizar(nome || "").trim().replace(/\s+/g, " ");

export function contasDisponiveis(config) {
  const contas = new Map(config.cartoes.map((item) => [chaveBanco(item.banco), { ...item, credito: true }]));
  for (const item of config.bancos || []) contas.set(chaveBanco(item.banco), item);
  return [...contas.values()].sort((a, b) => a.banco.localeCompare(b.banco, "pt-BR"));
}

const fluxo = (item) => item.tipo === "entrada" ? item.centavos : -item.centavos;
const pertence = (item, conta) => item.revisado && chaveBanco(item.banco) === chaveBanco(conta.banco);
const movimentoConta = (item) => item.quitacao || item.meio !== "credito";
const saldoPorLancamentos = (conta) => conta.saldoPorLancamentos ?? ((conta.saldoInicial ?? 0) === 0);
function movimentosTransferencia(item) {
  return item.tipo === "transferencia"
    ? [{ ...item, tipo: "despesa" }, { ...item, tipo: "entrada", banco: item.bancoDestino }]
    : [item];
}

function movimentosEmConta(conta, linhas, inicio, fim) {
  const chave = chaveBanco(conta.banco);
  return linhas.filter((item) => item.revisado && item.dia >= inicio && item.dia <= fim && movimentoConta(item) &&
    (chaveBanco(item.banco) === chave || chaveBanco(item.bancoDestino) === chave))
    .flatMap(movimentosTransferencia).filter((item) => pertence(item, conta));
}

export function saldoConta(conta, linhas, fim) {
  const historico = saldoPorLancamentos(conta);
  if (!historico && (!conta.dataSaldo || conta.dataSaldo > fim)) return null;
  return (historico ? 0 : conta.saldoInicial) + movimentosEmConta(conta, linhas, historico ? "" : conta.dataSaldo, fim)
    .reduce((saldo, item) => saldo + fluxo(item), 0);
}

export function identificarMovimentoSemConta(contas) {
  const cadastradas = new Set(contas.map(({ banco }) => chaveBanco(banco)));
  return (item) => item.tipo !== "transferencia" && Boolean(item.meio) && movimentoConta(item) &&
    !naCarteira(item) && !cadastradas.has(chaveBanco(item.banco));
}

export function posicaoCaixa(contas, linhas, data, banco = "") {
  const selecao = chaveBanco(banco);
  const ativas = contas.filter((conta) => !conta.arquivado);
  const saldos = ativas.filter((conta) => !selecao || chaveBanco(conta.banco) === selecao).map((conta) =>
    ({ nome: conta.banco, valor: saldoConta(conta, linhas, data),
      referencia: saldoPorLancamentos(conta) ? null : { data: conta.dataSaldo, valor: conta.saldoInicial } }));
  const carteiraCadastrada = ativas.some((conta) => chaveBanco(conta.banco) === "carteira");
  if (!selecao || selecao === "carteira") {
    const dinheiro = totais(linhas.filter((item) => item.dia <= data && naCarteira(item) &&
      (!carteiraCadastrada || !item.banco))).saldo;
    if (!carteiraCadastrada || dinheiro) {
      saldos.push({ nome: carteiraCadastrada ? "Dinheiro sem conta" : "Carteira", valor: dinheiro, referencia: null });
    }
  }
  if (!selecao) {
    const semConta = identificarMovimentoSemConta(contas);
    const movimentos = linhas.filter((item) => item.revisado && item.dia <= data && semConta(item));
    if (movimentos.length) {
      saldos.push({ nome: "Movimentos sem conta vinculada", semConta: true,
        valor: movimentos.reduce((saldo, item) => saldo + fluxo(item), 0), referencia: null });
    }
  }
  const apurados = saldos.filter(({ valor }) => valor !== null);
  return { data, saldos, total: apurados.length ? apurados.reduce((total, { valor }) => total + valor, 0) : null };
}

export function posicaoCartao(conta, linhas, dataAtual) {
  const itens = linhas.filter((item) => pertence(item, conta) && (item.meio === "credito" || item.quitacao) &&
    (item.cartaoId || "") === (conta.cartaoId || ""));
  const inicioGrupo = new Map();
  for (const item of itens) {
    if (item.grupo && (!inicioGrupo.has(item.grupo) || item.dia < inicioGrupo.get(item.grupo))) {
      inicioGrupo.set(item.grupo, item.dia);
    }
  }
  const faturas = new Map();
  const referencia = conta.usadoInicial != null && conta.dataCredito && conta.dataCredito <= dataAtual ? conta.dataCredito : "";
  let semDistribuir = referencia ? conta.usadoInicial : 0;
  const faturasIniciais = referencia ? conta.faturasIniciais || [] : [];
  if (semDistribuir > 0 && !faturasIniciais.length) {
    const prazo = faturaDe(referencia, conta);
    faturas.set(prazo.competencia, { ...prazo, chave: prazo.competencia, total: semDistribuir, inicial: semDistribuir, pago: 0 });
    semDistribuir = 0;
  }
  for (const { mes, centavos } of faturasIniciais) {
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
        if (aplicado) (fatura.pagamentos ??= []).push({ item, centavos: aplicado });
        pagamento -= aplicado;
      }
      if (!item.faturaAlvo) semDistribuir -= Math.min(pagamento, semDistribuir);
    } else {
      const prazo = item.faturaAlvo ? faturaDaCompetencia(item.faturaAlvo, conta) : faturaDe(item.dia, conta);
      const fatura = faturas.get(prazo.competencia) || { ...prazo, chave: prazo.competencia, total: 0, pago: 0 };
      fatura.total -= fluxo(item);
      (fatura.movimentos ??= []).push(item);
      if (ehEncargo(item)) (fatura.encargos ??= []).push(item);
      faturas.set(prazo.competencia, fatura);
    }
  }
  let saldoCredor = 0;
  const lista = [...faturas.values()].sort((a, b) => a.vencimento.localeCompare(b.vencimento)).map((item) => {
    const creditoAnterior = Math.min(saldoCredor, Math.max(0, item.total - item.pago));
    const total = item.total - creditoAnterior;
    saldoCredor -= creditoAnterior;
    if (item.movimentos?.some((movimento) => movimento.estornoDe)) saldoCredor += Math.max(0, item.pago - total);
    return { ...item, total, ...(creditoAnterior ? { creditoAnterior } : {}), aberto: Math.max(0, total - item.pago) };
  });
  const inicialEmAberto = lista.reduce((saldo, item) =>
    saldo + Math.max(0, Math.min(item.inicial || 0, item.total) - item.pago), semDistribuir);
  return { faturas: lista, semDistribuir, inicialEmAberto,
    usado: lista.reduce((soma, item) => soma + item.aberto, semDistribuir) };
}

export function cartoesDoBanco(conta) {
  if (!conta?.credito) return [];
  const adicionais = conta.cartoesAdicionais || [];
  return [
    { ...conta, cartaoId: "", nomeCartao: adicionais.length ? "Cartão principal" : "" },
    ...adicionais.map(({ id, nome, ...credito }) => ({
      ...credito, banco: conta.banco, cores: conta.cores, arquivado: conta.arquivado, cartaoId: id, nomeCartao: nome
    }))
  ];
}

export function posicoesCredito(conta, linhas, dataAtual) {
  const cartoes = cartoesDoBanco(conta).map((cartao) => ({ cartao, posicao: posicaoCartao(cartao, linhas, dataAtual) }));
  const compartilhado = conta.limiteCompartilhado && cartoes.length > 1
    ? { limite: conta.limiteConjunto, usado: cartoes.reduce((total, { posicao }) => total + posicao.usado, 0) } : null;
  return { cartoes, compartilhado };
}

export function situacaoFatura(fatura, ciclo, atual) {
  if (fatura.total < 0) return "Crédito";
  if (!fatura.aberto) return "Quitada";
  if (fatura.vencimento < atual) return "Vencida";
  if (fatura.competencia < ciclo) return "Fechada";
  return fatura.competencia === ciclo ? "Em formação" : "Futura";
}

export function montarBancos({ el, criar, estado, formulario, atualizaConfig, editar, hoje, dialogo, mensagem }) {
  let conciliando;
  el("saldo-conta-form").addEventListener("submit", (evento) => {
    evento.preventDefault();
    const dia = el("saldo-conta-data").value;
    const extrato = lerValorExtrato(el("saldo-conta-valor").value);
    const app = dia && saldoConta(conciliando, estado().lancamentos, dia);
    el("saldo-conta-resultado").textContent = !dia || extrato == null ? "Informe a data e o saldo do extrato." :
      app == null ? "Sem saldo apurado para esta data." : "Meu Caixa " + moeda(app) + " · Extrato " + moeda(extrato) +
      " · " + (extrato === app ? "Saldos conferem" : "Diferença (extrato − app) " + moeda(extrato - app));
  });
  function conferirSaldo(conta) {
    conciliando = conta;
    el("saldo-conta-form").reset();
    el("saldo-conta-titulo").textContent = "Conferir saldo · " + conta.banco;
    el("saldo-conta-data").value = hoje();
    el("saldo-conta-data").max = hoje();
    el("saldo-conta-resultado").textContent = "";
    el("saldo-conta-dialogo").showModal();
  }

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
    const conta = nomeEmEdicao ? contaSalva() : null;
    const saldo = conta ? saldoConta(conta, estado().lancamentos, hoje()) : null;
    campo("previa-saldo").textContent = saldo === null ? "—" : moeda(saldo);
    colorirBanco(campo("previa-cor"), banco, coresEscolhidas, true);
    campo("restaurar-cores").disabled = Object.keys(coresEscolhidas).length === 0;
  }

  function mostrarCartao() {
    const ativo = campo("credito").checked;
    campo("cartao").hidden = !ativo;
    for (const nome of campos) campo(nome).required = ativo;
    if (!ativo) campo("credito-data").required = false;
    mostrarCartoesExtras();
    previaCartao();
  }

  const listaCartoes = campo("lista-cartoes");

  function mostrarCartoesExtras() {
    const habilitado = estado().config.multiplosCartoes && campo("credito").checked;
    campo("cartoes-extras").hidden = !habilitado;
    campo("cartoes-extras").disabled = !habilitado;
    const temAdicionais = listaCartoes.children.length > 0;
    campo("adicionar-cartao").disabled = listaCartoes.children.length >= 8;
    campo("opcoes-limite").hidden = !temAdicionais;
    const compartilhado = habilitado && temAdicionais && campo("modo-limite").value === "compartilhado";
    campo("limite-conjunto-box").hidden = !compartilhado;
    campo("limite-conjunto").disabled = !compartilhado;
    campo("previa-disponivel").parentElement.hidden = compartilhado;
  }

  function adicionarCartao(cartao = null) {
    const grupo = criar("fieldset", "conta-cartao-extra config-form");
    grupo.dataset.id = cartao?.id || novoId();
    grupo.append(criar("legend", "", "Cartão adicional"));
    const adicionarCampo = (chave, titulo, conteudo, tipo = "text") => {
      const rotulo = criar("label", "", titulo);
      const entrada = criar("input", "form-control");
      entrada.dataset.campo = chave;
      entrada.type = tipo;
      entrada.required = true;
      if (tipo === "number") { entrada.min = 1; entrada.max = 31; }
      else entrada.maxLength = chave === "nome" ? 40 : 17;
      if (chave === "limite") entrada.inputMode = "decimal";
      entrada.value = conteudo ?? "";
      rotulo.append(entrada);
      grupo.append(rotulo);
      return entrada;
    };
    const nome = adicionarCampo("nome", "Nome do cartão", cartao?.nome);
    adicionarCampo("limite", "Limite individual (R$)", cartao ? valor(cartao.limite) : "");
    adicionarCampo("fechamento", "Dia do fechamento", cartao?.fechamento, "number");
    adicionarCampo("vencimento", "Dia do vencimento", cartao?.vencimento, "number");
    if (!cartao) grupo.append(botao("Remover cartão", () => { grupo.remove(); mostrarCartoesExtras(); }));
    listaCartoes.append(grupo);
    mostrarCartoesExtras();
    if (!cartao) nome.focus();
  }

  function lerCartoesExtras() {
    const anteriores = new Map((contaSalva()?.cartoesAdicionais || []).map((item) => [item.id, item]));
    const cartoesAdicionais = [...listaCartoes.children].map((grupo) => {
      const { id } = grupo.dataset;
      const ler = (chave) => grupo.querySelector('[data-campo="' + chave + '"]').value.trim();
      const limite = lerValor(ler("limite"));
      const nome = ler("nome").replace(/\s+/g, " ");
      if (!nome || limite === null) throw new Error("Confira o nome e o limite de cada cartão.");
      return { ...anteriores.get(id), id, nome, limite, fechamento: Number(ler("fechamento")), vencimento: Number(ler("vencimento")) };
    });
    const limiteCompartilhado = cartoesAdicionais.length > 0 && campo("modo-limite").value === "compartilhado";
    const limiteConjunto = limiteCompartilhado ? lerValor(campo("limite-conjunto").value) : null;
    if (limiteCompartilhado && !limiteConjunto) throw new Error("Informe um limite compartilhado maior que zero.");
    return { cartoesAdicionais, limiteCompartilhado, limiteConjunto };
  }

  campo("adicionar-cartao").addEventListener("click", () => adicionarCartao());
  campo("modo-limite").addEventListener("change", mostrarCartoesExtras);

  function contaSalva() {
    return contasDisponiveis(estado().config).find((item) => chaveBanco(item.banco) === chaveBanco(nomeEmEdicao));
  }

  function temFaturasSalvas(conta) {
    return conta?.credito && (conta.faturasIniciais?.length > 0 || conta.usadoInicial > 0 || conta.cartoesAdicionais?.length > 0);
  }

  const avisoFaturas = "Este cartão tem faturas cadastradas ou limite usado inicial. Remova esses dados e salve com o crédito ativo antes de desmarcar.";

  function avisarCredito(texto = "") {
    campo("credito-aviso").textContent = texto;
    campo("credito-aviso").hidden = !texto;
  }

  async function alterarCredito() {
    avisarCredito();
    const conta = contaSalva();
    if (!campo("credito").checked && conta?.cartoesAdicionais?.length) {
      campo("credito").checked = true;
      avisarCredito("Mantenha o crédito ativo para preservar os cartões já cadastrados e suas faturas.");
    } else if (!campo("credito").checked && (temFaturasSalvas(conta) || campo("faturas").children.length)) {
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
    const infoCiclo = campo("fatura-automatica");
    const vence = !mensal && calendario && conta.usadoInicial > 0 && /^\d{4}-\d{2}-\d{2}$/.test(conta.dataCredito)
      ? faturaDe(conta.dataCredito, conta).vencimento : "";
    infoCiclo.hidden = !vence;
    infoCiclo.textContent = vence ? moeda(conta.usadoInicial) + " vão para a fatura com vencimento em " + dataCurta(vence) + "." : "";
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
    campo("saldo-modo").value = conta.saldoInicial == null || saldoPorLancamentos(conta) ? "historico" : "referencia";
    mostrarReferencia();
    campo("rende").checked = Boolean(conta.rendimentoCdi);
    campo("percentual-cdi").value = conta.rendimentoCdi?.percentual ? conta.rendimentoCdi.percentual / 100 : "";
    campo("teto-cdi").value = valor(conta.rendimentoCdi?.teto);
    mostrarRendimento();
    campo("credito").checked = Boolean(conta.credito);
    campo("limite").value = valor(conta.limite);
    const somaFaturas = (conta.faturasIniciais || []).reduce((total, { centavos }) => total + centavos, 0);
    campo("usado").value = somaFaturas > 0 && somaFaturas === conta.usadoInicial ? "" : valor(conta.usadoInicial);
    campo("credito-data").value = conta.dataCredito || hoje();
    campo("faturas-mensais").checked = Boolean(conta.faturasIniciais?.length);
    campo("faturas").replaceChildren();
    for (const fatura of conta.faturasIniciais || []) adicionarFatura(fatura);
    listaCartoes.replaceChildren();
    campo("modo-limite").value = conta.limiteCompartilhado ? "compartilhado" : "individual";
    campo("limite-conjunto").value = valor(conta.limiteConjunto);
    for (const cartao of conta.cartoesAdicionais || []) adicionarCartao(cartao);
    campo("fechamento").value = conta.fechamento || "";
    campo("vencimento").value = conta.vencimento || "";
    campo("erro").hidden = true;
    avisarCredito();
    previaCores();
    mostrarCartao();
  }

  function mostrarReferencia() {
    const usarBase = campo("saldo-modo").value === "referencia";
    for (const id of ["saldo", "data"]) {
      campo(id).disabled = !usarBase;
      campo(id).closest("label").hidden = !usarBase;
    }
  }

  function mostrarRendimento() {
    const habilitado = estado().config.investimentosCdi === true;
    const ativo = habilitado && campo("rende").checked;
    campo("rende").disabled = !habilitado;
    campo("rendimentos-box").hidden = !habilitado;
    campo("cdi-config").hidden = !ativo;
    campo("percentual-cdi").disabled = !ativo;
    campo("teto-cdi").disabled = !ativo;
  }

  campo("rende").addEventListener("change", () => {
    mostrarRendimento();
    if (campo("rende").checked) campo("percentual-cdi").focus();
  });
  campo("cancelar").addEventListener("click", () => formularioBanco());
  campo("saldo-modo").addEventListener("change", mostrarReferencia);
  mostrarReferencia();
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
      const historico = campo("saldo-modo").value === "historico";
      const dataSaldo = historico ? contaSalva()?.dataSaldo || hoje() : campo("data").value;
      const texto = campo("saldo").value.trim().replace(/^−/, "-");
      const saldo = historico ? 0 : lerValor(texto.replace(/^[-+]\s*/, ""));
      if (!banco || !dataSaldo || saldo === null) throw new Error("Confira o nome, a data e o saldo inicial.");
      const credito = campo("credito").checked;
      if (!credito && temFaturasSalvas(contaSalva())) throw new Error(avisoFaturas);
      if (!nomeEmEdicao && contasDisponiveis(estado().config).some((item) => item.arquivado && chaveBanco(item.banco) === chaveBanco(banco))) {
        throw new Error("Este banco está em Bancos excluídos. Restaure o cadastro para voltar a usá-lo.");
      }
      const dadosCartao = lerCartao();
      const limite = credito ? dadosCartao.limite : null;
      if (credito && limite === null) throw new Error("Informe o limite do cartão em reais.");
      const conta = { banco, dataSaldo, saldoInicial: texto.startsWith("-") && saldo ? -saldo : saldo, saldoPorLancamentos: historico, credito, limite,
        cores: Object.keys(coresEscolhidas).length ? { ...coresEscolhidas } : null };
      if (estado().config.investimentosCdi) {
        conta.rendimentoCdi = null;
        if (campo("rende").checked) {
          const percentual = Math.round(campo("percentual-cdi").valueAsNumber * 100);
          const textoTeto = campo("teto-cdi").value.trim();
          const teto = textoTeto ? lerValor(textoTeto) : null;
          if (!Number.isInteger(percentual) || percentual < 1 || percentual > 100000 || (textoTeto && !teto)) {
            throw new Error("Confira o percentual do CDI e o saldo máximo que rende.");
          }
          conta.rendimentoCdi = { percentual, teto };
        }
      }
      if (credito) {
        if (campo("usado").value.trim() && dadosCartao.usadoInicial === null) {
          throw new Error("Confira o valor já usado no cartão.");
        }
        const faturas = dadosCartao.faturasIniciais;
        if (campo("faturas-mensais").checked && !faturas.length) {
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
        if (estado().config.multiplosCartoes) Object.assign(conta, lerCartoesExtras());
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

  function linhaFatura(conta, fatura, ciclo, atual) {
    const linha = criar("div", "fatura-linha");
    const nome = mesNome(fatura.vencimento.slice(0, 7), true);
    linha.append(criar("strong", "", nome + " · " + situacaoFatura(fatura, ciclo, atual)),
      criar("small", "muted", "Vence em " + dataCurta(fatura.vencimento) + " · Total " + moeda(fatura.total) +
        " · Em aberto " + moeda(fatura.aberto)));
    if (fatura.aberto && !conta.arquivado) linha.append(botao("Registrar pagamento", () => editar({
      banco: conta.banco, meio: "transferencia", quitacao: true, centavos: fatura.aberto,
      faturaAlvo: fatura.chave, cartaoId: conta.cartaoId, descricao: "Pagamento de fatura", dia: atual
    })));
    return linha;
  }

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

  function painelLimite(limite, usado, nome, compartilhado = false) {
    const metricas = criar("dl", "banco-metricas limite-cartao");
    metricas.append(metrica(compartilhado ? "Limite compartilhado" : "Limite total", limite == null ? "—" : moeda(limite)),
      metrica("Limite usado", moeda(usado)),
      metrica("Limite disponível", limite == null ? "—" : moeda(limite - usado)));
    if (!(limite > 0)) return [metricas];
    const uso = criar("div", "uso-cartao");
    const barra = criar("progress");
    barra.max = limite;
    barra.value = Math.min(usado, limite);
    barra.setAttribute("aria-label", "Uso do limite de " + nome);
    uso.append(barra, criar("span", "muted", new Intl.NumberFormat("pt-BR", { style: "percent", maximumFractionDigits: 1 })
      .format(usado / limite) + " do limite usado"));
    return [metricas, uso];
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
    mostrarCartoesExtras();
    previaCartao();
    const abertas = new Set([...el("painel-bancos").querySelectorAll(".banco-faturas[open]")].map((item) => item.dataset.conta));
    const simuladores = new Map([...el("contas").querySelectorAll(".simulador-cartao")].map((item) =>
      [item.dataset.cartao, { aberto: item.open, valor: item.querySelector("input").value }]));
    mostrarRendimento();
    const ativas = [];
    const excluidas = [];
    for (const conta of contas) {
      const cartao = criar("article", "panel banco-card");
      colorirBanco(cartao, conta.banco, conta.cores);
      cartao.dataset.conta = chaveBanco(conta.banco);
      const cab = criar("div", "panel-head");
      const { cartoes, compartilhado } = posicoesCredito(conta, lancamentos, atual);
      const posicao = cartoes.length ? { faturas: cartoes.flatMap(({ posicao }) => posicao.faturas),
        usado: cartoes.reduce((total, { posicao }) => total + posicao.usado, 0) } : null;
      const acoes = criar("div", "banco-card-acoes");
      if (!conta.arquivado) acoes.append(botao("Editar", () => {
        formularioBanco(conta);
        campo("saldo").focus();
        el("banco-form").scrollIntoView({ block: "nearest" });
      }));
      if (!conta.arquivado) acoes.append(botao("Conferir saldo", () => conferirSaldo(conta)));
      acoes.append(botao(conta.arquivado ? "Restaurar banco" : "Excluir banco", () => alternarArquivo(conta, posicao)));
      cab.append(criar("h2", "banco-nome", conta.banco), acoes);
      const saldo = saldoConta(conta, lancamentos, atual);
      const fechamentoMes = saldoConta(conta, lancamentos, fim);
      const movimentos = movimentosEmConta(conta, lancamentos, inicio, fim);
      const quantia = (tipo) => moeda(movimentos.filter((item) => item.tipo === tipo).reduce((soma, item) => soma + item.centavos, 0));
      const metricas = criar("dl", "banco-metricas");
      metricas.append(
        metrica("Saldo em conta hoje", saldo === null ? "—" : moeda(saldo)),
        metrica("Saldo no fim do mês", fechamentoMes === null ? "—" : moeda(fechamentoMes)),
        metrica("Créditos em conta no mês", quantia("entrada")),
        metrica("Débitos em conta no mês", quantia("despesa"))
      );
      const rendimentos = movimentos.filter(ehRendimento).reduce((soma, item) => soma + item.centavos, 0);
      if (conta.rendimentoCdi || rendimentos) {
        metricas.append(metrica("Rendimentos creditados no mês", moeda(rendimentos)));
        if (conta.rendimentoCdi) metricas.append(metrica("Rentabilidade informada",
          (conta.rendimentoCdi.percentual / 100).toLocaleString("pt-BR") + "% do CDI"));
      }
      cartao.append(cab, metricas);
      if (compartilhado) cartao.append(...painelLimite(compartilhado.limite, compartilhado.usado, conta.banco, true));
      for (const { cartao: credito, posicao: { faturas, usado, semDistribuir } } of cartoes) {
        const chave = cartao.dataset.conta + "/" + credito.cartaoId;
        if (credito.nomeCartao) cartao.append(criar("h3", "banco-cartao-titulo", credito.nomeCartao));
        if (!compartilhado) cartao.append(...painelLimite(credito.limite, usado, credito.nomeCartao || conta.banco));
        const detalhe = criar("details", "banco-faturas");
        detalhe.dataset.conta = chave;
        detalhe.open = abertas.has(chave);
        const datas = "Fecha no dia " + credito.fechamento + " · vence no dia " + credito.vencimento;
        detalhe.append(criar("summary", "", compartilhado ? "Faturas · " + moeda(usado) + " em uso" : "Faturas"),
          criar("p", "muted", datas));
        const visiveis = faturas.filter((item) => item.aberto || item.vencimento.slice(0, 7) === mes);
        if (semDistribuir) detalhe.append(criar("p", "muted fatura-sem-vencimento",
          moeda(semDistribuir) + " de limite usado sem vencimento informado."));
        if (!visiveis.length && !semDistribuir) detalhe.append(criar("p", "muted", "Nenhuma fatura em aberto ou com vencimento neste mês."));
        const ciclo = faturaDe(atual, credito).competencia;
        for (const fatura of visiveis) detalhe.append(linhaFatura(credito, fatura, ciclo, atual));
        cartao.append(detalhe);
        const limite = compartilhado?.limite ?? credito.limite;
        if (limite != null && !conta.arquivado) {
          const simulador = simular({ ...credito, limite }, compartilhado?.usado ?? usado, simuladores.get(chave));
          simulador.dataset.cartao = chave;
          cartao.append(simulador);
        }
      }
      if (!posicao) cartao.append(criar("p", "muted sem-cartao", "Sem cartão de crédito cadastrado"));
      (conta.arquivado ? excluidas : ativas).push(cartao);
    }
    el("contas").replaceChildren(...ativas);
    el("contas-excluidas").replaceChildren(...excluidas);
    el("bancos-excluidos").hidden = !excluidas.length;
    if (!ativas.length) el("contas").append(criar("p", "muted", "Cadastre um banco para acompanhar o saldo e as faturas."));
  }
  return renderizarBancos;
}
