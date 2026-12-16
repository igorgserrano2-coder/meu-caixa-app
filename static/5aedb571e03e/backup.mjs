import { meios } from "./frase.mjs";
import { baixar, dataCurta, descricaoLinha, hoje, lancamentoFinanceiro, tipos } from "./recursos.mjs";

const LIMITE_BACKUP = 15_000_000;
const LIMITE_COMPROVANTE = 2 * 1024 * 1024;
const ID_VALIDO = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

export function comprovantesDoBackup(pacote) {
  const arquivos = pacote.comprovantes;
  if (!Array.isArray(arquivos)) throw new Error("O backup não contém uma lista válida de comprovantes.");
  const lancamentos = new Set(pacote.lancamentos.map(({ id }) => id));
  const porLancamento = new Map();
  for (const arquivo of arquivos) {
    if (!arquivo || !lancamentos.has(arquivo.lancamento) || !ID_VALIDO.test(arquivo.id) ||
        typeof arquivo.nome !== "string" || !arquivo.nome.trim() || arquivo.nome.length > 120 ||
        typeof arquivo.conteudo !== "string" || !arquivo.conteudo || arquivo.conteudo.length % 4 ||
        !/^[A-Za-z0-9+/]+={0,2}$/.test(arquivo.conteudo)) {
      throw new Error("O backup contém um comprovante inválido ou sem lançamento correspondente.");
    }
    const bytes = arquivo.conteudo.length * 3 / 4 - (arquivo.conteudo.endsWith("==") ? 2 : arquivo.conteudo.endsWith("=") ? 1 : 0);
    const ids = porLancamento.get(arquivo.lancamento) || new Set();
    if (bytes > LIMITE_COMPROVANTE || ids.has(arquivo.id) || ids.size >= 4) {
      throw new Error("O backup contém comprovantes repetidos ou acima do limite permitido.");
    }
    ids.add(arquivo.id);
    porLancamento.set(arquivo.lancamento, ids);
  }
  return arquivos;
}

export async function incluirComprovantes(pacote, api, andamento) {
  const novo = { ...pacote, versao: 3, comprovantes: [] };
  let bytes = new Blob([JSON.stringify(novo)]).size;
  const conferirLimite = () => {
    if (bytes > LIMITE_BACKUP) throw new Error("O backup com comprovantes excede 15 MB. Você ainda pode baixar a cópia sem comprovantes.");
  };
  conferirLimite();
  const total = pacote.lancamentos.length;
  for (let i = 0; i < total; i++) {
    const { id: lancamento } = pacote.lancamentos[i];
    andamento(i + 1, total);
    const lista = await api("comprovantes", "GET", { lancamento });
    for (const { id } of lista) {
      const salvo = await api("comprovantes/arquivo", "GET", { lancamento, id });
      const arquivo = { lancamento, id, nome: salvo.nome, conteudo: salvo.conteudo };
      bytes += new Blob([JSON.stringify(arquivo)]).size + Number(novo.comprovantes.length > 0);
      conferirLimite();
      novo.comprovantes.push(arquivo);
    }
  }
  return novo;
}

export function situacaoCopia(dias, atual = hoje(), hora = Number(new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo", hour: "2-digit", hourCycle: "h23"
}).format(new Date()))) {
  if (!dias.length) return { texto: "Ainda não há cópias automáticas desta conta. Você já pode baixar o backup atual.", atrasada: false };
  const maisRecente = dias[0];
  const ontem = new Date(Date.parse(atual + "T00:00:00Z") - 86400000).toISOString().slice(0, 10);
  const atrasada = maisRecente < (hora >= 5 ? atual : ontem);
  const texto = "Última cópia bem-sucedida em " + dataCurta(maisRecente) + ". " +
    (atrasada ? "A cópia esperada está atrasada. Você pode baixar o backup atual agora." :
      dias.length + " de até 7 cópias disponíveis.");
  return { texto, atrasada };
}

export async function gerarPlanilha(lancamentos, biblioteca = import("./xlsx-0.20.3.mjs"), veiculos = []) {
  const { utils, write } = await biblioteca;
  const tabela = [[
    "Data", "Descrição", "Tipo", "Valor (R$)", "Pagamento", "Banco", "Situação", "Categoria", "Frase original", "Banco de destino", "Veículo"
  ], ...lancamentos.map(lancamentoFinanceiro).filter(Boolean).map((item) => [
    Date.parse(item.dia + "T00:00:00Z") / 86400000 + 25569, item.descricao, tipos[item.tipo], item.centavos / 100,
    meios[item.meio] || "", item.banco, item.revisado ? "Confirmado" : "Pendente", item.categoria || "", item.frase || "",
    item.bancoDestino || "", veiculos.find(({ id }) => id === item.veiculoId)?.placa || ""
  ])];
  const aba = utils.aoa_to_sheet(tabela);
  for (let i = 2; i <= tabela.length; i++) {
    aba["A" + i].z = "dd/mm/yyyy";
    aba["D" + i].z = '"R$" #,##0.00';
  }
  aba["!cols"] = [14, 45, 25, 16, 24, 23, 15, 22, 55, 23].map((wch) => ({ wch }));
  aba["!autofilter"] = { ref: aba["!ref"] };
  const livro = utils.book_new();
  utils.book_append_sheet(livro, aba, "Lançamentos Meu Caixa");
  const frota = lancamentos.filter((item) => item.veiculoId);
  if (frota.length) {
    const registros = frota.map((item) => {
      const veiculo = veiculos.find(({ id }) => id === item.veiculoId);
      return [item.dia, veiculo?.nome || "", veiculo?.placa || "", item.descricao, tipos[item.tipo],
        item.centavos / 100, item.diaFinanceiro || "", item.diaFinanceiro ? meios[item.meio] : "", item.diaFinanceiro ? item.banco : ""];
    });
    const abaFrota = utils.aoa_to_sheet([["Data na frota", "Veículo", "Placa", "Descrição", "Tipo", "Valor (R$)",
      "Data no financeiro", "Forma", "Conta"], ...registros]);
    abaFrota["!cols"] = [17, 22, 14, 37, 14, 16, 20, 19, 22].map((wch) => ({ wch }));
    utils.book_append_sheet(livro, abaFrota, "Frotas");
  }
  return write(livro, { bookType: "xlsx", type: "array", compression: true });
}

export function montarBackup({ el, api, estado, fila, conta, dialogo, mensagem, atualizar }) {
  function descarregar(pacote) {
    baixar("meu-caixa-" + pacote.data.slice(0, 10) + ".json", JSON.stringify(pacote), "application/json");
  }

  async function restaurar(pacote) {
    if (pacote?.formato !== "meu-caixa" || ![1, 2, 3].includes(pacote.versao) ||
        !Array.isArray(pacote.lancamentos) ||
        pacote.lancamentos.some((item) => !item || !ID_VALIDO.test(item.id) || !/^\d{4}-\d{2}-\d{2}$/.test(item.dia) || !tipos[item.tipo]) ||
        (pacote.versao >= 2 && (!pacote.config || !Array.isArray(pacote.contasFuturas) ||
          pacote.contasFuturas.some((item) => !item || !ID_VALIDO.test(item.id))))) {
      throw new Error("Escolha um backup JSON exportado pelo Meu Caixa.");
    }
    if (pacote.versao >= 2 && pacote.conta !== conta) throw new Error("Este backup pertence a outra conta.");
    const comprovantes = pacote.versao === 3 ? comprovantesDoBackup(pacote) : [];
    const investimentos = pacote.investimentos ?? [];
    if (!Array.isArray(investimentos) || investimentos.some((item) => !item || !ID_VALIDO.test(item.id) ||
        !["ativo", "movimento"].includes(item.registro))) throw new Error("Confira os investimentos da cópia.");
    const ordenados = [...investimentos.filter((item) => item.registro === "ativo"),
      ...investimentos.filter((item) => item.registro === "movimento")];
    const { lancamentos, contasFuturas } = estado();
    const semRepetir = (itens, atuais) => {
      const ids = new Set(atuais.map((item) => item.id));
      return itens.filter((item) => {
        if (ids.has(item.id)) return false;
        ids.add(item.id);
        return true;
      });
    };
    const linhas = semRepetir(pacote.lancamentos, lancamentos);
    const futuros = semRepetir(pacote.versao >= 2 ? pacote.contasFuturas : [], contasFuturas);
    const cabecalho = { versao: Math.min(pacote.versao, 2), origem: pacote.conta };
    const config = pacote.versao >= 2 ? pacote.config : null;
    const novos = config ? (await api("backup/restaurar", "POST", { ...cabecalho, config, conferir: true })).configuracoes : 0;
    if (!linhas.length && !futuros.length && !novos && !comprovantes.length && !ordenados.length) {
      mensagem("Os dados desta cópia já estão na sua conta.");
      return;
    }
    if (!await dialogo("Restaurar backup?", linhas.length + " lançamentos, " + futuros.length +
      " contas futuras e " + novos + " itens de configuração podem ser adicionados. " +
      (ordenados.length ? ordenados.length + " registros de investimentos serão conferidos. " : "") +
      (comprovantes.length ? comprovantes.length + " comprovantes serão conferidos. " : "") + "Os dados atuais serão preservados.",
    [...comprovantes.slice(0, 6).map(({ nome }) => "Comprovante · " + nome),
      ...linhas.slice(0, 6).map((item) => descricaoLinha(item) + " · " + dataCurta(item.dia))], "Importar")) return;
    let salvos = 0;
    let arquivosConferidos = 0;
    try {
      // Registre as baixas antes de trazer regras recorrentes que possam gerar pendências.
      const estornos = linhas.filter((linha) => linha.estornoDe);
      const dependeDoCartao = (linha) => linha.cartaoId || linha.veiculoId || (linha.faturaAlvo && !linha.quitacao);
      const base = linhas.filter((linha) => !linha.estornoDe && !dependeDoCartao(linha));
      const comCartao = linhas.filter((linha) => !linha.estornoDe && dependeDoCartao(linha)).concat(estornos);
      for (const [campo, lote] of [["lancamentos", base], ["contasFuturas", futuros]]) {
        for (let i = 0; i < lote.length; i += 30) {
          const retorno = await api("backup/restaurar", "POST", { ...cabecalho, [campo]: lote.slice(i, i + 30) });
          salvos += retorno[campo];
        }
      }
      if (novos) salvos += (await api("backup/restaurar", "POST", { ...cabecalho, config })).configuracoes;
      for (let i = 0; i < comCartao.length; i += 30) {
        const retorno = await api("backup/restaurar", "POST", { ...cabecalho, lancamentos: comCartao.slice(i, i + 30) });
        salvos += retorno.lancamentos;
      }
      for (let i = 0; i < ordenados.length; i += 50) {
        salvos += (await api("backup/restaurar", "POST", { ...cabecalho, investimentos: ordenados.slice(i, i + 50) })).investimentos;
      }
      for (const arquivo of comprovantes) {
        await api("comprovantes", "POST", arquivo);
        arquivosConferidos++;
        el("backup-arquivos-status").textContent = arquivosConferidos + " de " + comprovantes.length + " comprovantes conferidos.";
      }
    } catch (erro) {
      throw new Error(salvos + " itens importados e " + arquivosConferidos + " comprovantes conferidos. " + erro.message);
    } finally {
      await atualizar({ silencioso: true });
    }
    mensagem(salvos + " itens restaurados na sua conta.");
  }

  function acao(id, executar) {
    el(id).addEventListener("click", async (evento) => {
      const botao = evento.currentTarget;
      botao.disabled = true;
      try { await executar(); }
      catch (erro) { mensagem(erro.message, true); }
      finally { botao.disabled = false; }
    });
  }

  acao("backup", async () => {
    const status = el("backup-arquivos-status");
    const comArquivos = el("backup-incluir-comprovantes").checked;
    status.textContent = "";
    let pacote = await api("backup/atual");
    const ids = new Set(pacote.lancamentos.map((item) => item.id));
    const rascunhos = fila().map((item) => item.linha).filter((item) => !ids.has(item.id));
    if (comArquivos) {
      try {
        pacote = await incluirComprovantes(pacote, api, (numero, total) => {
          status.textContent = "Conferindo comprovantes do lançamento " + numero + " de " + total + "…";
        });
      } catch (erro) {
        status.textContent = "";
        throw erro;
      }
    }
    const completo = { ...pacote, lancamentos: [...pacote.lancamentos, ...rascunhos] };
    if (new Blob([JSON.stringify(completo)]).size > LIMITE_BACKUP) throw new Error("O backup excede o limite de 15 MB.");
    descarregar(completo);
    if (comArquivos) {
      const quantidade = pacote.comprovantes.length;
      status.textContent = quantidade + (quantidade === 1 ? " comprovante incluído no backup." : " comprovantes incluídos no backup.");
    }
  });
  acao("backup-planilha", async () => {
    const pacote = await api("backup/atual");
    const arquivo = await gerarPlanilha(pacote.lancamentos, undefined, pacote.config.veiculos || []);
    baixar("lancamentos-meu-caixa-" + hoje() + ".xlsx", arquivo, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  });
  el("restaurar").addEventListener("change", async (evento) => {
    const campo = evento.target;
    const arquivo = campo.files[0];
    if (!arquivo) return;
    campo.disabled = true;
    el("backup-arquivos-status").textContent = "";
    try {
      if (arquivo.size > LIMITE_BACKUP) throw new Error("O arquivo de backup excede 15 MB.");
      let pacote;
      try { pacote = JSON.parse(await arquivo.text()); }
      catch { throw new Error("O arquivo não é um backup JSON válido."); }
      await restaurar(pacote);
    } catch (erro) { mensagem(erro.message, true); }
    finally { campo.value = ""; campo.disabled = false; }
  });

  const detalhe = el("backup-automatico");
  const seletor = el("backup-data");
  const infoAnexos = el("backup-anexos-status");
  detalhe.addEventListener("toggle", async () => {
    if (!detalhe.open) return;
    el("backup-escolha").hidden = true;
    const status = el("backup-status");
    status.classList.remove("value-out");
    status.textContent = "Buscando suas cópias…";
    infoAnexos.textContent = "";
    try {
      const dias = await api("backup/lista");
      const completos = await api("backup/anexos").catch(() => []);
      const porDia = new Map(completos.map(({ dia, quantidade }) => [dia, quantidade]));
      seletor.replaceChildren(...dias.map((dia) => {
        const quantidade = porDia.get(dia);
        const rotulo = quantidade == null ? " · dados" : " · " + quantidade + " comprovante(s)";
        return new Option(dataCurta(dia) + rotulo, dia);
      }));
      infoAnexos.textContent = completos.length ? "Última cópia completa em " + dataCurta(completos[0].dia) +
        " (" + completos[0].quantidade + " comprovante(s))." : "Ainda sem cópia automática completa com comprovantes.";
      el("backup-escolha").hidden = !dias.length;
      const { texto, atrasada } = situacaoCopia(dias);
      status.textContent = texto;
      status.classList.toggle("value-out", atrasada);
    } catch (erro) { status.textContent = erro.message; }
  });
  const copiaSelecionada = () => api("backup/copiar", "GET", { dia: seletor.value });
  acao("backup-automatico-baixar", async () => descarregar(await copiaSelecionada()));
  acao("backup-automatico-restaurar", async () => restaurar(await copiaSelecionada()));
}
