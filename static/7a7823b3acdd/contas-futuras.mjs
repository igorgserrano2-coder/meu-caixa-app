import { meios, lerValor } from "./frase.mjs";
import { dataCurta, dataNoMes, moeda, novoId } from "./recursos.mjs";
import { chaveBanco } from "./bancos.mjs";

export function ocorrenciasContasFuturas(contas, lancamentos, mes) {
  const pagos = new Map(lancamentos.filter((item) => item.revisado && item.contaFutura)
    .map((item) => [item.contaFutura, item]));
  return contas.flatMap((conta) => {
    const mesInicial = conta.vencimento.slice(0, 7);
    if (mes < mesInicial || (!conta.mensal && mes !== mesInicial)) return [];
    const vencimento = conta.mensal ? dataNoMes(mes, Number(conta.vencimento.slice(-2))) : conta.vencimento;
    return [{ conta, vencimento, pago: pagos.get(conta.id + "@" + vencimento) }];
  }).sort((a, b) => a.vencimento.localeCompare(b.vencimento) || a.conta.descricao.localeCompare(b.conta.descricao, "pt-BR"));
}

export function montarContasFuturas({ el, criar, estado, hoje, formulario, conectado, dialogo, mensagem,
  salvarConta, excluirConta, registrarPagamento }) {
  const campo = (id) => el("futura-" + id);
  let emEdicao;
  let paraPagar;
  let pagando = false;

  function limpar() {
    campo("form").reset();
    emEdicao = null;
    campo("vencimento").value = hoje();
    campo("vencimento").disabled = false;
    campo("mensal").disabled = false;
    campo("cancelar").hidden = true;
    campo("salvar").textContent = "Salvar conta futura";
  }

  function editarConta(conta) {
    emEdicao = conta;
    for (const chave of ["descricao", "vencimento", "meio", "banco"]) campo(chave).value = conta[chave];
    campo("valor").value = (conta.centavos / 100).toFixed(2).replace(".", ",");
    campo("mensal").checked = conta.mensal;
    const temPagamento = estado().lancamentos.some((item) => item.contaFutura?.startsWith(conta.id + "@"));
    campo("vencimento").disabled = temPagamento;
    campo("mensal").disabled = temPagamento;
    campo("cancelar").hidden = false;
    campo("salvar").textContent = "Salvar alterações";
    campo("descricao").focus();
  }

  limpar();
  campo("cancelar").addEventListener("click", limpar);
  formulario("futura-form", async () => {
    if (!conectado()) throw new Error("Conecte à planilha para salvar a conta.");
    const descricao = campo("descricao").value.trim();
    const centavos = lerValor(campo("valor").value);
    const vencimento = campo("vencimento").value;
    const meio = campo("meio").value;
    const banco = campo("banco").value.trim();
    if (!descricao || !centavos || !vencimento || (meio === "debito" && !banco)) {
      throw new Error("Confira a descrição, o valor, o vencimento e o banco para débito.");
    }
    await salvarConta({
      id: emEdicao?.id || novoId(), versao: emEdicao?.versao, descricao, centavos, vencimento, meio, banco,
      mensal: campo("mensal").checked
    });
    limpar();
    mensagem("Conta futura salva.");
  });

  function botao(rotulo, acao) {
    const botao = criar("button", "btn btn-outline-secondary btn-sm", rotulo);
    botao.type = "button";
    botao.addEventListener("click", acao);
    return botao;
  }

  async function confirmarExclusao(item, botao) {
    if (!conectado()) {
      mensagem("Conecte à planilha para excluir a conta.", true);
      return;
    }
    const { conta, vencimento } = item;
    const detalhes = [conta.descricao + " · " + moeda(conta.centavos) + " · Vencimento " + dataCurta(vencimento)];
    const impacto = conta.mensal
      ? "A programação mensal inteira será excluída, incluindo os próximos vencimentos."
      : "O vencimento será removido de Contas futuras e da Central de Faturas.";
    botao.disabled = true;
    try {
      if (!await dialogo("Excluir conta futura?", impacto + " Você pode restaurar a programação em Histórico e lixeira. Os pagamentos já registrados continuam nos lançamentos.",
        detalhes, "Excluir", true)) return;
      const { excluida } = await excluirConta(conta);
      if (emEdicao?.id === conta.id) limpar();
      mensagem(excluida ? "Conta futura excluída." : "Esta conta futura já foi removida.");
    } catch (erro) {
      mensagem(erro.message, true);
    } finally {
      botao.disabled = false;
    }
  }

  function abrirPagamento(item) {
    paraPagar = item;
    campo("pagamento-resumo").textContent = item.conta.descricao + " · " + moeda(item.conta.centavos) +
      " · Vencimento " + dataCurta(item.vencimento);
    campo("pagamento-data").max = hoje();
    campo("pagamento-data").value = hoje();
    campo("pagamento-erro").hidden = true;
    campo("pagamento").showModal();
  }

  campo("pagamento-cancelar").addEventListener("click", () => { if (!pagando) campo("pagamento").close(); });
  campo("pagamento").addEventListener("cancel", (evento) => { if (pagando) evento.preventDefault(); });
  formulario("futura-pagamento-form", async () => {
    pagando = true;
    campo("pagamento-cancelar").disabled = true;
    try {
      if (!conectado()) throw new Error("Conecte à planilha para registrar o pagamento.");
      const { conta, vencimento } = paraPagar;
      const pago = await registrarPagamento({ id: conta.id, versao: conta.versao, vencimento, dia: campo("pagamento-data").value });
      campo("pagamento").close();
      mensagem("Pagamento registrado como despesa em " + dataCurta(pago.dia) + ".");
    } catch (erro) {
      campo("pagamento-erro").textContent = erro.message;
      campo("pagamento-erro").hidden = false;
    } finally {
      pagando = false;
      campo("pagamento-cancelar").disabled = false;
    }
  });

  function linha(item, planejamento) {
    const { conta, vencimento, pago } = item;
    const no = criar("div", "linha-central-fatura futura-linha");
    const resumo = criar("div");
    resumo.append(criar("strong", "", conta.descricao), criar("small", "muted",
      [meios[conta.meio], conta.banco, "Vence em " + dataCurta(vencimento), conta.mensal ? "Mensal" : "",
        pago ? "Paga em " + dataCurta(pago.dia) : vencimento < hoje() ? "Vencida" : "Pendente"].filter(Boolean).join(" · ")));
    no.append(resumo, criar("strong", "valor-fatura", moeda(pago?.centavos ?? conta.centavos)));
    if (planejamento) {
      const acoes = criar("div", "banco-card-acoes futura-linha-acoes");
      if (!pago) acoes.append(botao("Editar", () => editarConta(conta)), botao("Registrar pagamento", () => abrirPagamento(item)));
      const excluir = botao("Excluir", (evento) => confirmarExclusao(item, evento.currentTarget));
      excluir.classList.replace("btn-outline-secondary", "btn-outline-danger");
      excluir.setAttribute("aria-label", "Excluir conta futura " + conta.descricao);
      acoes.append(excluir);
      no.append(acoes);
    }
    return no;
  }

  function renderizar(mes, { central = false, banco = "" } = {}) {
    const { contasFuturas, lancamentos } = estado();
    const ocorrencias = ocorrenciasContasFuturas(contasFuturas, lancamentos, mes);
    const itens = central ? ocorrencias.filter((item) => !item.pago && (!banco || chaveBanco(item.conta.banco) === banco)) : ocorrencias;
    if (central) {
      el("futuras-central-total").textContent = moeda(itens.reduce((soma, item) => soma + item.conta.centavos, 0)) + " a pagar no mês";
    }
    const vazio = "Nenhuma " + (central ? "conta futura pendente" : "conta futura") + " para esse mês.";
    el(central ? "futuras-central-lista" : "futuras-planejadas").replaceChildren(
      ...(itens.length ? itens.map((item) => linha(item, !central)) : [criar("p", "muted", vazio)])
    );
  }
  return { renderizar, editarConta };
}
