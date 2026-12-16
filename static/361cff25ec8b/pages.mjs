import { interpretar, lerValor, meios, normalizar } from "./frase.mjs";
import { contaAtiva, requisicao } from "./acesso.mjs";
import { montarCalculadora } from "./calculadora.mjs";
import { montarBackup } from "./backup.mjs";
import { montarAssinaturas } from "./assinaturas.mjs";
import { faixaMensal, filtrosResumo, renderizarComposicao, renderizarFluxo, renderizarPainelResumo } from "./resumo-graficos.mjs";
import { montarCentralFaturas } from "./central-faturas.mjs";
import { montarConciliacao } from "./conciliacao.mjs";
import { montarComprovantes } from "./comprovantes.mjs";
import { montarHistorico } from "./historico.mjs";
import { montarPrevisao } from "./previsao.mjs";
import { montarContasFuturas } from "./contas-futuras.mjs";
import { animarTela, aplicarTema, prepararPaletas, revelarGrafico } from "./aparencia.mjs";
import { cartoesDoBanco, chaveBanco, contasDisponiveis, montarBancos, posicaoCaixa, posicaoCartao } from "./bancos.mjs";
import { configurarVoz } from "./voz.mjs";
import { montarFrota, nomeVeiculo, lancamentosPessoais } from "./frota.mjs";
import { montarGestao } from "./gestao.mjs";
import { montarCarteiraInvestimentos } from "./carteira-investimentos.mjs";
import { montarInvestimentos } from "./investimentos.mjs";
import { baixarCSV, baixarPDF, imprimir } from "./relatorios.mjs";
import {
  armazenamento, hoje, moeda, dataCurta, tipos, categoriasBase, novoId, ordem, periodos, mesNome,
  totais, filtrar, agrupar, sugerirCategoria, dataNoMes, faturaDe, faturaDaCompetencia, parcelasDe, descricaoLinha,
  detalhesPagamento, naCarteira, destinoRecebimento, ehEncargo
} from "./recursos.mjs";

const el = (id) => document.getElementById(id);
const chaveFila = contaAtiva === "principal" ? "fila" : "fila:" + contaAtiva;
const intervaloSincronizacao = contaAtiva === "principal" ? 2000 : 15000;
const criar = (tag, classe = "", texto = "") => {
  const item = document.createElement(tag);
  item.className = classe;
  item.textContent = texto;
  return item;
};
const views = {
  inicio: ["Resumo", "Entradas, despesas e saldo do período."],
  lista: ["Lançamentos", "Encontre, edite ou exclua os registros do mês."],
  revisao: ["Revisão", "Veja os lançamentos aguardando confirmação."],
  relatorios: ["Relatórios", "Escolha o período e os filtros do relatório."],
  bancos: ["Bancos", "Acompanhe suas contas, cartões, limites e faturas."],
  carteira: ["Carteira", "Saldo e movimentações em dinheiro."],
  faturas: ["Central de faturas", "Veja os vencimentos e quanto ainda falta pagar em cada cartão."],
  investimentos: ["Investimentos", "Acompanhe o saldo que rende e os créditos do extrato."],
  frota: ["Frotas", "Entradas, despesas e lucro por veículo."],
  gestao: ["Planejamento", "Contas futuras, recorrências e orçamentos."]
};
const semCategoria = "(Sem categoria)";
const configVazia = { versao: 0, favoritos: [], recorrencias: [], cartoes: [], orcamentos: [], bancos: [], veiculos: [] };
let estado = { lancamentos: [], config: configVazia, contasFuturas: [] };
let conectado = false;
let carregado = false;
let view = "inicio";
let editando;
let carregando;
let revisaoRemota = "";
let ultimaResposta = "";
let gravando = 0;
let alteracoes = 0;
let ultimaFalha = 0;
let falhas = 0;
let suporteBancos = false;
let ultimoDiaRenderizado = "";
let enviando;
let fila = [];
let linhasRelatorio = [];
let contextoRelatorio = "";
let filaVolatil = false;
let editorOcupado = false;
let pendenciaEmDestaque = "";
const temposDeProgresso = new Map();
const animacoesDeProgresso = new Map();
const selecionados = new Set();
const paraExcluir = new Map();
let excluindoLote = false;

function progresso(alvo, valor, texto, { esperando = false, falhou = false } = {}) {
  const prefixo = "envio-" + alvo;
  const caixa = el(prefixo);
  clearTimeout(temposDeProgresso.get(alvo));
  clearInterval(animacoesDeProgresso.get(alvo));
  caixa.hidden = valor == null;
  if (valor == null) return;
  const barra = el(prefixo + "-barra");
  const percentual = el(prefixo + "-percentual");
  const inicio = barra.value;
  caixa.dataset.esperando = false;
  caixa.dataset.falhou = falhou;
  caixa.dataset.pronto = false;
  el(prefixo + "-status").textContent = texto;
  barra.setAttribute("aria-valuetext", texto);

  const mostrar = (atual) => {
    barra.value = atual;
    percentual.textContent = atual + "%";
    caixa.dataset.pronto = atual === 100;
  };
  const reduzido = matchMedia("(prefers-reduced-motion: reduce)").matches;
  if ((esperando || valor === 100) && !reduzido) {
    const comeco = performance.now();
    const destino = esperando ? 90 : 100;
    const animacao = setInterval(() => {
      const tempo = performance.now() - comeco;
      const fracao = esperando ? 1 - Math.exp(-tempo / 1850) : Math.min(1, tempo / 210);
      const atual = Math.min(destino, Math.round(inicio + (destino - inicio) * fracao));
      mostrar(atual);
      if (atual === destino) {
        clearInterval(animacao);
        caixa.dataset.esperando = esperando;
      }
    }, 45);
    animacoesDeProgresso.set(alvo, animacao);
  } else {
    mostrar(valor);
    caixa.dataset.esperando = esperando;
  }
  if (valor === 100 && alvo !== "editor") {
    temposDeProgresso.set(alvo, setTimeout(() => { caixa.hidden = true; }, 3500));
  }
}

async function api(rota, metodo = "GET", corpo = null) {
  if (metodo === "GET") return requisicao(rota, metodo, corpo);
  alteracoes++;
  gravando++;
  try { return await requisicao(rota, metodo, corpo); }
  finally {
    alteracoes++;
    gravando--;
    revisaoRemota = ultimaResposta = "";
  }
}

function mensagem(texto = "", erro = false) {
  el("aviso").textContent = texto;
  el("aviso").hidden = !texto;
  el("aviso").classList.toggle("error", erro);
}

function atualizarConexao() {
  const legenda = conectado ? "Planilha conectada" : carregado ? "Sem conexão com a planilha" : "Conectando à planilha…";
  const texto = (el("caixa").dataset.demo === "sim" ? "Prévia · " : "") + legenda +
    (fila.length ? " · " + fila.length + (filaVolatil ? " aguardando envio nesta aba" : " aguardando sincronização") : "");
  if (el("conexao").textContent !== texto) el("conexao").textContent = texto;
  el("conexao").classList.toggle("sync-ok", conectado);
}

function guardarFila() {
  filaVolatil = !armazenamento(chaveFila, fila);
  atualizarConexao();
  if (filaVolatil && fila.length) mensagem("O navegador bloqueou o armazenamento. Mantenha esta aba aberta até sincronizar.", true);
}

async function atualizar({ silencioso = false } = {}) {
  if (carregando) return carregando;
  if (gravando) return;
  const versaoLocal = alteracoes;
  const estavaConectado = conectado;
  carregando = (async () => {
    let mudou = !carregado;
    try {
      const resposta = await api("estado", "GET", { revisao: revisaoRemota });
      if (versaoLocal !== alteracoes) return;
      conectado = true;
      falhas = 0;
      if (!resposta.inalterado) {
        revisaoRemota = resposta.revisao || "";
        const resumo = revisaoRemota || JSON.stringify(resposta);
        if (resumo !== ultimaResposta) {
          ultimaResposta = resumo;
          suporteBancos = Array.isArray(resposta.config.bancos);
          estado = { lancamentos: resposta.lancamentos.sort(ordem), config: { ...configVazia, ...resposta.config },
            contasFuturas: resposta.contasFuturas || [] };
          preencherListas();
          mudou = true;
        }
      }
    } catch (erro) {
      if (versaoLocal !== alteracoes) return;
      ultimaFalha = Date.now();
      falhas++;
      if (!silencioso || falhas >= 2) conectado = false;
      if (!silencioso) mensagem(erro.message, true);
    } finally {
      carregado = true;
      atualizarConexao();
      if (mudou || estavaConectado !== conectado || ultimoDiaRenderizado !== hoje()) renderizar();
    }
  })();
  try { await carregando; } finally { carregando = null; }
}

function atualizaLinha(linha) {
  const existe = estado.lancamentos.findIndex((item) => item.id === linha.id);
  if (existe < 0) estado.lancamentos.push(linha);
  else estado.lancamentos[existe] = linha;
  estado.lancamentos.sort(ordem);
  preencherListas();
}

async function sincronizar() {
  if (enviando) return enviando;
  if (!navigator.onLine || !fila.some((item) => !item.erro)) return;
  enviando = (async () => {
    const pendentes = [...fila];
    try {
      for (const item of pendentes) {
        if (item.erro) continue;
        try {
          if (item.linha.id === pendenciaEmDestaque) progresso("rapido", 45, "Salvando a pendência na planilha…", { esperando: true });
          atualizaLinha(await api("lancamentos", "POST", item.linha));
          fila = fila.filter((outro) => outro.linha.id !== item.linha.id);
          conectado = true;
          if (item.linha.id === pendenciaEmDestaque) progresso("rapido", 100, "Salvo na planilha · disponível em Revisão");
        } catch (erro) {
          if (erro.conexao) {
            conectado = false;
            mensagem("Lançamento salvo no dispositivo e aguardando sincronização.");
            if (fila.some((outro) => outro.linha.id === pendenciaEmDestaque)) {
              progresso("rapido", el("envio-rapido-barra").value, "Salvo no aparelho · aguardando conexão");
            }
            break;
          }
          item.erro = erro.message;
          if (item.linha.id === pendenciaEmDestaque) {
            progresso("rapido", el("envio-rapido-barra").value, erro.message, { falhou: true });
          }
        }
        guardarFila();
      }
    } finally {
      atualizarConexao();
      renderizar();
    }
  })();
  try { await enviando; } finally { enviando = null; }
}

function guardarPendencia(linha) {
  pendenciaEmDestaque = linha.id;
  fila.push({ linha: { ...linha, revisado: false } });
  guardarFila();
  progresso("rapido", navigator.onLine ? 0 : 25, filaVolatil ? "Pronto para enviar nesta aba" :
    navigator.onLine ? "Pendência guardada no aparelho" : "Salvo no aparelho · aguardando conexão");
  renderizar();
  sincronizar();
}

function preencher(select, valores, primeiro) {
  if (!select) return;
  const antes = select.value;
  select.replaceChildren(...(primeiro ? [new Option(primeiro, "")] : []),
    ...valores.map(([valor, rotulo]) => new Option(rotulo, valor)));
  if ([...select.options].some((item) => item.value === antes)) select.value = antes;
}

function preencherListas() {
  const contas = contasDisponiveis(estado.config);
  const registrados = contas.map((item) => item.banco);
  const bancos = [...new Set(estado.lancamentos.flatMap((item) => [item.banco, item.bancoDestino]).filter(Boolean).concat(registrados))].sort();
  const categorias = [...new Set([...categoriasBase, ...estado.lancamentos.map((item) => item.categoria).filter(Boolean)])].sort();
  for (const id of ["filtro-banco", "resumo-banco"]) preencher(el(id), bancos.map((item) => [item, item]), "Todos");
  for (const id of ["filtro-categoria", "resumo-categoria"]) preencher(el(id), [...categorias, semCategoria].map((item) => [item, item]), "Todas");
  preencher(el("lote-categoria"), categorias.map((item) => [item, item]), "Manter categoria");
  const excluidos = new Set(contas.filter((item) => item.arquivado).map((item) => chaveBanco(item.banco)));
  el("bancos").replaceChildren(...[...new Set(["Nubank", "Inter", "Itaú", ...bancos])]
    .filter((item) => !excluidos.has(chaveBanco(item))).map((item) => new Option(item, item)));
  if (!el("editor").open) preencherBancosEditor();
  conciliacao.selecionarBanco();
  el("categorias").replaceChildren(...categorias.map((item) => new Option(item, item)));
}

const opcaoOutro = "\u0001";

function preencherBancosEditor(valor = "") {
  const nomes = [...new Set([...el("bancos").options].map((item) => item.value))];
  const conhecido = nomes.find((nome) => chaveBanco(nome) === chaveBanco(valor));
  const select = el("banco-selecao");
  preencher(select, [...nomes.map((nome) => [nome, nome]), [opcaoOutro, "Outro banco…"]], "Sem banco");
  select.value = conhecido || (valor ? opcaoOutro : "");
  el("banco").value = conhecido ? "" : valor;
  el("outro-banco").hidden = select.value !== opcaoOutro;
}

function dialogo(titulo, texto, detalhes = [], acao = "Confirmar", destrutivo = false) {
  const dialog = el("confirmacao");
  el("conf-titulo").textContent = titulo;
  el("conf-texto").textContent = texto;
  el("conf-botao").textContent = acao;
  el("conf-botao").classList.toggle("btn-excluir", destrutivo);
  const lista = el("conf-lista");
  lista.hidden = !detalhes.length;
  lista.replaceChildren(...detalhes.map((item) => criar("li", "", item)));
  dialog.returnValue = "";
  dialog.showModal();
  return new Promise((resolve) => dialog.addEventListener("close", () => resolve(dialog.returnValue === "ok"), { once: true }));
}

function formulario(id, acao) {
  el(id).addEventListener("submit", async (evento) => {
    evento.preventDefault();
    const botao = evento.submitter;
    if (botao?.disabled) return;
    if (botao) botao.disabled = true;
    try { await acao(evento); }
    catch (erro) { mensagem(erro.message, true); }
    finally { if (botao) botao.disabled = false; }
  });
}

async function atualizaConfig(chave, transformar) {
  if (!conectado) throw new Error("Conecte à planilha para alterar o planejamento.");
  if (chave === "bancos" && !suporteBancos) throw new Error("O cadastro de bancos ainda está sendo atualizado. Tente mais tarde.");
  const config = estado.config;
  const salva = await api("config", "PUT", { ...config, [chave]: transformar(config[chave]) });
  if (chave === "bancos" && !Array.isArray(salva.bancos)) throw new Error("O cadastro de bancos ainda está sendo atualizado. Tente mais tarde.");
  estado.config = { ...configVazia, ...salva };
  preencherListas();
  renderizar();
  mensagem(chave === "bancos" ? "Banco salvo." : chave === "veiculos" ? "Frota atualizada." : "Planejamento atualizado.");
  await atualizar();
}

function navegar(nova) {
  if (!views[nova]) return;
  if (view !== nova) mensagem();
  if (view === "lista" && nova !== "lista") paraExcluir.clear();
  if (view === "gestao" && nova !== "gestao") historico.fechar();
  view = nova;
  document.body.dataset.view = view;
  const [titulo, subtitulo] = views[view];
  el("titulo").textContent = titulo;
  el("subtitulo").textContent = subtitulo;
  const inicio = view === "inicio";
  const relatorioFaturas = view === "relatorios" && el("relatorio-tipo").value === "faturas";
  const relatorioLancamentos = view === "relatorios" && !relatorioFaturas;
  el("captura").hidden = !inicio;
  el("resumo-abrir-filtros").hidden = !inicio;
  el("resumo-filtros").hidden = !inicio || el("resumo-abrir-filtros").getAttribute("aria-expanded") !== "true";
  el("resumo-cartao-vencimentos").hidden = !inicio;
  el("resumo-contextos").hidden = !inicio;
  el("mes-box").hidden = ["revisao", "relatorios", "faturas"].includes(view);
  el("resumo").hidden = !inicio && !relatorioLancamentos && view !== "carteira";
  el("graficos").hidden = !inicio;
  el("previsao").hidden = !inicio;
  el("lista").hidden = !relatorioLancamentos && !["inicio", "lista", "carteira"].includes(view);
  el("busca-box").hidden = view !== "lista";
  el("ver-lista").hidden = !inicio;
  el("revisao").hidden = view !== "revisao";
  el("modo-relatorio").hidden = view !== "relatorios";
  el("filtros").hidden = !relatorioLancamentos;
  el("relatorio").hidden = !relatorioLancamentos;
  el("gestao").hidden = view !== "gestao";
  el("frota").hidden = view !== "frota";
  el("painel-bancos").hidden = view !== "bancos";
  el("investimentos").hidden = view !== "investimentos";
  el("central-faturas").hidden = view !== "faturas" && !relatorioFaturas;
  el("faturas-contas-futuras").hidden = view !== "faturas";
  el("abrir-relatorio-faturas").hidden = relatorioFaturas;
  el("exportar-faturas").hidden = !relatorioFaturas;
  for (const item of document.querySelectorAll(".nav-item[data-view]")) {
    const ativo = item.dataset.view === view;
    item.classList.toggle("is-active", ativo);
    if (ativo) item.setAttribute("aria-current", "page");
    else item.removeAttribute("aria-current");
  }
  window.scrollTo(0, 0);
  renderizar();
  animarTela();
  if (inicio) ["grafico-meses", "grafico-gastos", "grafico-entradas", "resumo-fluxo"].forEach((id) => revelarGrafico(el(id)));
}

function filtrosRelatorio() {
  return { inicio: el("inicio").value, fim: el("fim").value, tipo: el("filtro-tipo").value,
    meio: el("filtro-meio").value, banco: el("filtro-banco").value, categoria: el("filtro-categoria").value };
}

function tabela(linhas) {
  const corpo = el("linhas");
  const selecionar = view === "lista";
  el("coluna-selecao").hidden = !selecionar;
  if (selecionar) {
    const versoes = new Map(linhas.map((item) => [item.id, item.versao]));
    for (const [id, versao] of paraExcluir) {
      if (versoes.get(id) !== versao) paraExcluir.delete(id);
    }
  }
  const rows = linhas.map((item) => {
    const row = document.createElement("tr");
    if (selecionar) {
      const celula = row.insertCell();
      celula.className = "col-selecao";
      const campo = criar("input");
      campo.type = "checkbox";
      campo.dataset.id = item.id;
      campo.dataset.versao = item.versao;
      campo.setAttribute("aria-label", "Selecionar " + descricaoLinha(item) + " · " + dataCurta(item.dia) + " · " + moeda(item.centavos));
      celula.append(campo);
    }
    const descricao = row.insertCell();
    descricao.className = "col-descricao";
    descricao.append(criar("strong", "", descricaoLinha(item)));
    const transferencia = item.tipo === "transferencia";
    if (item.categoria || item.quitacao || transferencia) {
      descricao.append(criar("small", "muted", transferencia ? tipos[item.tipo] : item.quitacao ? "Pagamento de fatura" : item.categoria));
    }
    const nomeCartao = item.cartaoId ? cartoesDoBanco(contaDoLancamento(item))
      .find((cartao) => cartao.cartaoId === item.cartaoId)?.nomeCartao : "";
    const pagamentoDetalhado = [detalhesPagamento(item), nomeCartao].filter(Boolean).join(" · ");
    const veiculo = estado.config.veiculos.find(({ id }) => id === item.veiculoId);
    if (veiculo) descricao.append(criar("small", "muted", veiculo.nome + (veiculo.placa ? " · " + veiculo.placa : "")));
    descricao.append(criar("small", "muted meta-movel", dataCurta(item.dia) + " · " + pagamentoDetalhado));
    const data = row.insertCell();
    data.className = "col-data";
    data.textContent = dataCurta(item.dia);
    const pagamento = row.insertCell();
    pagamento.className = "col-pagamento";
    pagamento.textContent = pagamentoDetalhado;
    const valor = row.insertCell();
    valor.className = "value-col " + (item.quitacao || transferencia ? "muted" : item.tipo === "entrada" ? "value-in" : "value-out");
    valor.textContent = (item.quitacao || transferencia ? "" : item.tipo === "entrada" ? "+ " : "− ") + moeda(item.centavos);
    const acao = criar("button", "btn btn-sm btn-outline-secondary", "Editar");
    acao.type = "button";
    acao.setAttribute("aria-label", "Editar " + descricaoLinha(item));
    acao.addEventListener("click", () => editor(item));
    row.insertCell().append(acao);
    return row;
  });
  corpo.replaceChildren(...rows);
  if (selecionar) atualizarSelecaoExclusao();
  el("tabela").hidden = !rows.length;
  el("lista-vazia").hidden = Boolean(rows.length);
  el("lista-vazia-ajuda").textContent = carregado && conectado ? "Os lançamentos confirmados do período aparecem aqui." : "Os dados da planilha ainda não foram carregados.";
}

function atualizarSelecaoExclusao() {
  const campos = [...el("linhas").querySelectorAll(".col-selecao input")];
  for (const campo of campos) {
    campo.checked = paraExcluir.has(campo.dataset.id);
    campo.disabled = excluindoLote;
    campo.closest("tr").classList.toggle("entrada-selecionada", campo.checked);
  }
  const todos = el("selecionar-lancamentos");
  todos.disabled = !campos.length || excluindoLote;
  todos.checked = Boolean(campos.length) && paraExcluir.size === campos.length;
  todos.indeterminate = Boolean(paraExcluir.size) && !todos.checked;
  el("excluir-selecionados").disabled = !paraExcluir.size || excluindoLote;
  el("exclusao-contagem").textContent = paraExcluir.size ? paraExcluir.size +
    (paraExcluir.size === 1 ? " selecionado" : " selecionados") : "";
}

async function excluirLancamentosSelecionados() {
  if (!conectado) throw new Error("Conecte à planilha para excluir.");
  const itens = estado.lancamentos.filter(({ id, versao }) => paraExcluir.get(id) === versao);
  if (!itens.length || excluindoLote) return;
  const { entrada, despesa } = totais(itens);
  const resumo = itens.map((item) =>
    descricaoLinha(item) + " · " + dataCurta(item.dia) + " · " + tipos[item.tipo] + " " +
    moeda(item.centavos) + " · " + detalhesPagamento(item));
  const quantidade = itens.length;
  const rotulo = quantidade === 1 ? "1 lançamento selecionado" : quantidade + " lançamentos selecionados";
  if (!await dialogo("Tem certeza que quer excluir?", rotulo + " · Entradas " + moeda(entrada) +
    " · Despesas " + moeda(despesa) + ". Você pode restaurar os itens em Histórico e lixeira.", resumo,
    quantidade === 1 ? "Excluir lançamento" : "Excluir " + quantidade + " lançamentos", true)) return;

  excluindoLote = true;
  atualizarSelecaoExclusao();
  let removidos = 0;
  progresso("exclusao", 0, "Movendo lançamentos para a lixeira…");
  progresso("exclusao", 45, "Movendo lançamentos para a lixeira…", { esperando: true });
  try {
    for (let inicio = 0; inicio < quantidade; inicio += 250) {
      const lote = itens.slice(inicio, inicio + 250).map(({ id, versao }) => ({ id, versao }));
      await api("lancamentos/lote", "DELETE", { itens: lote });
      const ids = new Set(lote.map(({ id }) => id));
      estado.lancamentos = estado.lancamentos.filter(({ id }) => !ids.has(id));
      for (const id of ids) paraExcluir.delete(id);
      removidos += ids.size;
    }
    progresso("exclusao", 100, "Exclusão concluída");
    mensagem(quantidade === 1 ? "Lançamento excluído." : quantidade + " lançamentos excluídos.");
  } catch (erro) {
    progresso("exclusao", el("envio-exclusao-barra").value, "Exclusão interrompida", { falhou: true });
    await atualizar({ silencioso: true });
    mensagem((removidos ? removidos + " removidos da lista. " : "") + erro.message, true);
  } finally {
    excluindoLote = false;
    preencherListas();
    renderizar();
  }
}

function listaPendencias() {
  const pendentes = estado.lancamentos.filter((item) => !item.revisado);
  const ids = new Set(pendentes.map((item) => item.id));
  for (const id of selecionados) if (!ids.has(id)) selecionados.delete(id);
  el("nav-count").hidden = !pendentes.length;
  el("nav-count").textContent = pendentes.length;
  if (view !== "revisao") return;
  el("lote").hidden = !pendentes.length;
  el("selecionar-todos").checked = Boolean(pendentes.length) && pendentes.every((item) => selecionados.has(item.id));
  el("pendentes").replaceChildren(...[...pendentes.map((item) => {
    const row = criar("div", "pending-row");
    const label = criar("label", "pending-label");
    const escolha = criar("input");
    escolha.type = "checkbox";
    escolha.checked = selecionados.has(item.id);
    escolha.addEventListener("change", () => {
      if (escolha.checked) selecionados.add(item.id); else selecionados.delete(item.id);
      el("selecionar-todos").checked = pendentes.every((linha) => selecionados.has(linha.id));
    });
    const texto = criar("span");
    texto.append(criar("strong", "", descricaoLinha(item)), criar("small", "", [
      item.centavos ? moeda(item.centavos) : "Sem valor", detalhesPagamento(item), item.categoria
    ].filter(Boolean).join(" · ")));
    label.append(escolha, texto);
    const btn = criar("button", "btn btn-sm btn-outline-secondary", "Revisar");
    btn.type = "button";
    btn.addEventListener("click", () => editor(item));
    row.append(label, btn);
    return row;
  }), ...fila.map((item) => {
    const row = criar("div", "pending-row");
    const texto = criar("div");
    texto.append(criar("strong", "", descricaoLinha(item.linha)), criar("small", "", item.erro || "Aguardando envio à planilha"));
    const btn = criar("button", "btn btn-sm btn-outline-secondary", "Descartar rascunho");
    btn.type = "button";
    btn.addEventListener("click", async () => {
      if (!await dialogo("Descartar rascunho?", descricaoLinha(item.linha))) return;
      if (enviando) {
        await enviando;
        if (!fila.includes(item)) {
          mensagem("O rascunho foi sincronizado. Ele já pode ser revisado ou excluído.");
          return;
        }
      }
      fila = fila.filter((outro) => outro !== item);
      if (item.linha.id === pendenciaEmDestaque) {
        pendenciaEmDestaque = "";
        progresso("rapido", null);
      }
      guardarFila();
      renderizar();
    });
    row.append(texto, btn);
    return row;
  })], ...(!pendentes.length && !fila.length
    ? [criar("p", "pending-empty", "Nenhum lançamento aguardando revisão.")] : []));
}

function rotuloGrupo(campo, chave) {
  return campo === "meio" ? meios[chave] || chave : campo === "mes" ? mesNome(chave, true) : chave;
}

function abrirRelatorioResumo(filtros, extras = {}) {
  if (!filtros.validos) return;
  el("inicio").value = filtros.inicio;
  el("fim").value = filtros.fim;
  for (const [campo, valor] of Object.entries({ ...filtros.campos, ...extras })) el("filtro-" + campo).value = valor;
  el("relatorio-tipo").value = "lancamentos";
  el("relatorio-escopo").value = "pessoal";
  navegar("relatorios");
}

function renderizarGraficos(mes, linhas, resumo, soma) {
  const contas = contasDisponiveis(estado.config);
  const pessoais = lancamentosPessoais(estado.lancamentos);
  const atual = hoje();
  const grupos = faixaMensal(resumo, mes).map(({ inicio, fim, mes }) => {
    const filtrados = filtrar(pessoais, { inicio, fim, ...resumo.campos });
    const soma = totais(filtrados);
    const saldo = resumo.fluxo ? soma.saldo : caixaNoPeriodo(contas, inicio, fim, atual, resumo.campos.banco)?.total ?? null;
    return { inicio, fim, mes, ...soma, saldo, quantidade: filtrados.filter((item) => !item.quitacao && item.tipo !== "transferencia").length };
  });
  el("resumo-serie").textContent = resumo.modo === "mes" ? "Últimos seis meses" : grupos.length === 12 ?
    "Até 12 meses no intervalo" : "Meses no intervalo";
  const mostrarSaldo = el("grafico-metrica").value === "saldo";
  const rotuloSaldo = resumo.fluxo ? "Resultado" : "Saldo disponível";
  const mensal = el("grafico-meses");
  mensal.style.setProperty("--meses", Math.max(1, grupos.length));
  const assinaturaMensal = JSON.stringify([mostrarSaldo, resumo, grupos]);
  if (mensal.dataset.dados !== assinaturaMensal) {
    mensal.dataset.dados = assinaturaMensal;
    el("legenda-meses").replaceChildren(...(mostrarSaldo
      ? [criar("span", "value-in", "● " + rotuloSaldo + " positivo"), criar("span", "value-out", "● " + rotuloSaldo + " negativo")]
      : [criar("span", "value-in", "● Entradas"), criar("span", "value-out", "● Despesas")]));
    const max = Math.max(1, ...grupos.flatMap((item) => mostrarSaldo ? [Math.abs(item.saldo)] : [item.entrada, item.despesa]));
    mensal.replaceChildren(...(grupos.some((item) => item.quantidade || (mostrarSaldo && item.saldo)) ? grupos.map((item, indice) => {
      const botao = criar("button", "mes-barras");
      botao.type = "button";
      botao.style.setProperty("--ordem", indice);
      botao.title = mostrarSaldo ? rotuloSaldo + " " + (item.saldo === null ? "ainda indisponível" : moeda(item.saldo))
        : "Entradas " + moeda(item.entrada) + " · Despesas " + moeda(item.despesa);
      botao.setAttribute("aria-label", mesNome(item.mes, true) + " · " + botao.title);
      const barras = criar("span", "barras");
      for (const [tipo, valor] of mostrarSaldo ? [[item.saldo < 0 ? "despesa" : "entrada", Math.abs(item.saldo)]]
        : [["entrada", item.entrada], ["despesa", item.despesa]]) {
        const barra = criar("span", "barra " + tipo);
        barra.style.height = (mostrarSaldo && item.saldo === null ? 0 : Math.max(valor ? 4 : 1, valor * 100 / max)) + "%";
        barras.append(barra);
      }
      botao.append(barras, criar("small", "", mesNome(item.mes)));
      const valores = criar("span", "mes-valores");
      const series = mostrarSaldo
        ? [[item.saldo < 0 ? "value-out" : item.saldo > 0 ? "value-in" : "", item.saldo]]
        : [["value-in", item.entrada], ["value-out", item.despesa]];
      for (const [classe, valor] of series) {
        valores.append(criar("span", classe, valor === null ? "—" : moeda(valor).replaceAll("\u00a0", " ")));
      }
      botao.append(valores);
      botao.addEventListener("click", () => abrirRelatorioResumo({ ...resumo, inicio: item.inicio, fim: item.fim }));
      return botao;
    }) : [criar("p", "muted", "Ainda não há histórico confirmado para exibir.")]));
    revelarGrafico(mensal);
  }

  renderizarComposicao({ el, criar, linhas, filtros: resumo, revelar: revelarGrafico, abrir: abrirRelatorioResumo });
  el("resumo-ver-movimentos").disabled = !conectado || !resumo.validos;
  renderizarFluxo({ painel: el("resumo-fluxo"), criar, soma, filtros: resumo, conectado, revelar: revelarGrafico });
}

function abrirAgenda(data = hoje(), banco = "", contaFutura = false) {
  el("faturas-mes").value = data.slice(0, 7);
  el("faturas-filtro").value = "abertas";
  navegar("faturas");
  el("faturas-banco").value = chaveBanco(banco);
  renderizarFaturas();
  if (contaFutura) el("faturas-contas-futuras").scrollIntoView({ block: "start" });
}

const periodoSemChave = ({ inicio, fim }) => ({ inicio, fim });

function caixaNoPeriodo(contas, inicio, fim, atual, banco) {
  if (!inicio || !fim || inicio > fim || inicio > atual) return null;
  return posicaoCaixa(contas, estado.lancamentos, fim < atual ? fim : atual, banco);
}

function caixaRelatorio() {
  const { inicio, fim, banco, tipo, meio, categoria } = filtrosRelatorio();
  return tipo || meio || categoria || el("relatorio-escopo").value !== "todos" ? null : caixaNoPeriodo(contasDisponiveis(estado.config), inicio, fim, hoje(), banco);
}

function explicarSaldo({ currentTarget }) {
  const atual = hoje();
  const { inicio, fim, campos, fluxo } = filtrosResumo(el, el("mes").value || atual.slice(0, 7), atual);
  const contas = contasDisponiveis(estado.config);
  const projecao = currentTarget.id === "previsao-ver-saldo";
  const caixa = projecao ? posicaoCaixa(contas, estado.lancamentos, atual, campos.banco) :
    !fluxo && caixaNoPeriodo(contas, inicio, fim, atual, campos.banco);
  if (caixa?.total == null) return;
  el("detalhes-saldo-periodo").textContent = "Data do saldo " + dataCurta(caixa.data) + (campos.banco ? " · " + campos.banco : "");
  el("detalhes-saldo-totais").replaceChildren(...[...caixa.saldos, { nome: "Total disponível", valor: caixa.total }].map(({ nome, valor }) => {
    const linha = criar("div");
    linha.append(criar("dt", "", nome), criar("dd", "", valor === null ? "Sem saldo nesta data" : moeda(valor)));
    return linha;
  }));
  const origens = el("detalhes-saldo-origens");
  origens.replaceChildren(criar("p", "muted", "O saldo considera movimentos confirmados até essa data. Compras no crédito entram nas despesas na data da compra e reduzem o saldo disponível quando a fatura é paga."));
  if (estado.lancamentos.some((item) => item.veiculoId && item.revisado && item.dia <= caixa.data)) {
    origens.append(criar("p", "muted", "Os totais de entradas e despesas do Resumo são pessoais. O saldo disponível também reflete o caixa movimentado pela frota."));
  }
  if (caixa.saldos.some(({ semConta }) => semConta)) {
    origens.append(criar("p", "muted", "Movimentos sem conta vinculada são valores confirmados, como Pix e boletos, sem um banco cadastrado associado. Eles compõem o total disponível."));
  }
  const referencias = caixa.saldos.filter(({ referencia }) => referencia?.data);
  if (referencias.length) {
    const detalhes = criar("details");
    const lista = criar("ul");
    lista.append(...referencias.map(({ nome, referencia }) => criar("li", "",
      nome + " · " + moeda(referencia.valor) + " de saldo de abertura em " + dataCurta(referencia.data))));
    detalhes.append(criar("summary", "", "Saldos de referência"), lista);
    origens.append(detalhes);
  }
  el("detalhes-saldo").showModal();
}

function renderizarRelatorio() {
  const selecao = filtrosRelatorio();
  const { inicio, fim, ...filtros } = selecao;
  const validos = Boolean(inicio && fim && inicio <= fim);
  const escopo = el("relatorio-escopo").value;
  const origem = escopo === "pessoal" ? lancamentosPessoais(estado.lancamentos) : escopo === "frota"
    ? estado.lancamentos.filter((item) => item.veiculoId) : estado.lancamentos;
  linhasRelatorio = validos ? filtrar(origem, selecao) : [];
  const textos = Object.entries(filtros).filter(([, valor]) => valor).map(([campo, valor]) =>
    campo === "tipo" ? tipos[valor] : campo === "meio" ? meios[valor] : valor);
  if (escopo !== "todos") textos.unshift(escopo === "pessoal" ? "Pessoal" : "Frota");
  contextoRelatorio = validos ? dataCurta(inicio) + " a " + dataCurta(fim) +
    (textos.length ? " | " + textos.join(" · ") : "") : "Selecione um período válido.";
  el("relatorio-contexto").textContent = contextoRelatorio;
  for (const id of ["csv", "pdf", "imprimir"]) el(id).disabled = !validos || !conectado;
  const campo = el("relatorio-grupo").value;
  const grupos = agrupar(linhasRelatorio, campo);
  el("relatorio-grupos").replaceChildren(...(grupos.length ? grupos.map((item) => {
    const row = criar("div", "report-row resumo-grupo");
    row.append(criar("strong", "", rotuloGrupo(campo, item.chave)),
      criar("span", "value-in", "+ " + moeda(item.entrada)), criar("span", "value-out", "− " + moeda(item.despesa)),
      criar("small", "muted saldo-grupo", "Resultado " + moeda(item.entrada - item.despesa)));
    return row;
  }) : [criar("p", "muted", "Nenhum lançamento confirmado para estes filtros.")]));
}

function renderizar() {
  const atual = hoje();
  if (!el("central-faturas").hidden) {
    ultimoDiaRenderizado = atual;
    listaPendencias();
    renderizarFaturas();
    return;
  }
  const mes = el("mes").value || atual.slice(0, 7);
  if (view === "investimentos") {
    ultimoDiaRenderizado = atual;
    listaPendencias();
    renderizarInvestimentos(mes, atual);
    renderizarCarteiraInvestimentos(mes, atual);
    return;
  }
  if (view === "frota") {
    ultimoDiaRenderizado = atual;
    listaPendencias();
    renderizarFrota(mes);
    return;
  }
  const linhasMes = filtrar(estado.lancamentos, periodoSemChave(periodos(mes)));
  const resumo = view === "inicio" ? filtrosResumo(el, mes, atual) : null;
  const pessoais = resumo ? lancamentosPessoais(estado.lancamentos) : [];
  const linhasResumo = resumo?.validos ? filtrar(pessoais, { inicio: resumo.inicio, fim: resumo.fim, ...resumo.campos }) : [];
  if (resumo) {
    el("mes-box").hidden = resumo.modo !== "mes";
    for (const id of ["resumo-inicio-box", "resumo-fim-box"]) el(id).hidden = resumo.modo !== "custom";
    const { banco, categoria, meio, tipo } = resumo.campos;
    const filtrosAtivos = [banco, categoria, meios[meio], tipos[tipo]].filter(Boolean);
    const quantidade = filtrosAtivos.length + Number(resumo.modo !== "mes");
    el("resumo-abrir-filtros").textContent = quantidade ? "Filtros (" + quantidade + ")" : "Filtros";
    el("resumo-contexto").textContent = resumo.validos
      ? [dataCurta(resumo.inicio) + " a " + dataCurta(resumo.fim), ...filtrosAtivos].join(" · ")
      : "Informe datas válidas para consultar o período.";
    const seletor = el("grafico-metrica");
    seletor.options[1].textContent = resumo.fluxo ? "Resultado" : "Saldo disponível";
  }
  const carteira = view === "carteira";
  const dinheiroMes = carteira ? linhasMes.filter(naCarteira) : [];
  if (view === "relatorios") renderizarRelatorio();
  const soma = totais(resumo ? linhasResumo : view === "relatorios" ? linhasRelatorio : carteira ? dinheiroMes : linhasMes);
  const contas = contasDisponiveis(estado.config);
  const caixa = resumo?.validos && !resumo.fluxo ? caixaNoPeriodo(contas, resumo.inicio, resumo.fim, atual, resumo.campos.banco) :
    view === "relatorios" ? caixaRelatorio() : null;
  const saldo = carteira ? posicaoCaixa(contas, estado.lancamentos, atual, "Carteira").total :
    (resumo && !resumo.fluxo) || caixa?.total != null ? caixa?.total : soma.saldo;
  el("saldo-titulo").textContent = carteira ? "Saldo da carteira hoje" :
    caixa?.data === atual ? "Saldo disponível hoje" : caixa?.total != null ? "Saldo disponível em " + dataCurta(caixa.data) :
      resumo && !resumo.fluxo ? "Saldo disponível" : "Resultado do período";
  el("saldo").textContent = conectado && resumo?.validos !== false && saldo != null ? moeda(saldo) : "—";
  el("ver-calculo-saldo").hidden = !conectado || !resumo || caixa?.total == null;
  el("entradas").textContent = conectado && resumo?.validos !== false ? moeda(soma.entrada) : "—";
  el("despesas").textContent = conectado && resumo?.validos !== false ? moeda(soma.despesa) : "—";
  ultimoDiaRenderizado = atual;
  const mesAnterior = periodos(mes, -1);
  const diaComparacao = Number(atual.slice(-2));
  const emAndamento = mes === atual.slice(0, 7);
  const periodoAnterior = { inicio: mesAnterior.inicio, fim: emAndamento ? dataNoMes(mesAnterior.mes, diaComparacao) : mesAnterior.fim };
  const periodoAtual = { ...periodoSemChave(periodos(mes)) };
  if (emAndamento) periodoAtual.fim = atual;
  const anteriores = resumo?.modo === "mes" ? filtrar(pessoais, { ...periodoAnterior, ...resumo.campos }) : [];
  const variacoes = resumo && conectado && anteriores.length
    ? [totais(filtrar(pessoais, { ...periodoAtual, ...resumo.campos })), totais(anteriores)] : null;
  for (const [id, tipo] of [["entradas", "entrada"], ["despesas", "despesa"]]) {
    const nota = el("resumo-var-" + id);
    const valor = variacoes ? variacoes[0][tipo] - variacoes[1][tipo] : 0;
    nota.textContent = variacoes ? (valor > 0 ? "+" : valor < 0 ? "−" : "") + moeda(Math.abs(valor)) + " ante mês anterior" : "";
  }
  el("comparacao").textContent = variacoes
    ? "Variação do fluxo ante " + mesNome(mesAnterior.mes, true) + " · " +
      moeda(variacoes[0].saldo - variacoes[1].saldo) +
      (emAndamento ? " no mesmo intervalo" : "") : "";

  const linhas = carteira ? dinheiroMes : view === "relatorios" ? linhasRelatorio : view === "lista"
    ? filtrar(estado.lancamentos, { ...periodoSemChave(periodos(mes)), busca: el("busca").value }).filter((item) => !ehEncargo(item)) : (resumo ? linhasResumo : linhasMes).slice(0, 6);
  el("lista-titulo").textContent = carteira ? "Movimentações em dinheiro no mês" :
    view === "relatorios" ? "Lançamentos filtrados" : resumo ? "Lançamentos do período" : "Lançamentos do mês";
  el("contagem").textContent = conectado ? linhas.length + (linhas.length === 1 ? " lançamento" : " lançamentos") : "";
  tabela(linhas);
  listaPendencias();
  if (resumo) {
    renderizarGraficos(mes, linhasResumo, resumo, soma);
    renderizarPainelResumo({ el, criar, contas, estado, atual, banco: resumo.campos.banco, conectado, abrir: abrirAgenda });
    renderizarPrevisao();
  }
  if (view === "inicio" || view === "gestao") renderizarGestao(mes, linhasMes);
  if (view === "gestao") {
    renderizarContasFuturas(mes);
    renderizarAssinaturas();
  }
  if (view === "bancos") renderizarBancos(mes);
}

function editor(linha = {}) {
  const editor = el("editor");
  if (editor.open) return;
  editando = { id: novoId(), tipo: "despesa", descricao: "", centavos: 0, dia: hoje(), meio: "",
    banco: "", categoria: "", frase: "", quitacao: false, ...linha };
  if (!editando.id) editando.id = novoId();
  abrirComprovantes(el("caixa").dataset.demo === "sim" ? {} : linha);
  const tiposEditaveis = [["despesa", tipos.despesa], ["entrada", tipos.entrada]];
  const tipoTransferencia = ["transferencia", tipos.transferencia];
  preencher(el("tipo"), linha.tipo === "transferencia" ? [tipoTransferencia] :
    linha.id || linha.versao || linha.regra || linha.daFrota ? tiposEditaveis : [...tiposEditaveis, tipoTransferencia]);
  el("editor-titulo").textContent = editando.estornoDe ? (linha.versao ? "Editar estorno" : "Registrar estorno") : ehEncargo(editando) ? (linha.versao ? "Editar encargos" : "Adicionar encargos") :
    linha.regra ? "Editar recorrência" : linha.revisado ?
    "Editar lançamento" : linha.versao ? "Revisar lançamento" : "Novo lançamento";
  for (const id of ["tipo", "descricao", "dia", "meio", "categoria"]) el(id).value = editando[id] || "";
  preencherBancosEditor(editando.banco);
  const veiculos = estado.config.veiculos.filter((item) => !item.arquivado || item.id === editando.veiculoId);
  preencher(el("veiculo"), veiculos.map((item) => [item.id, nomeVeiculo(item)]), linha.daFrota ? "Selecione o veículo" : "Sem veículo");
  el("veiculo").value = editando.veiculoId || "";
  const contasAtivas = contasDisponiveis(estado.config).filter((conta) => !conta.arquivado).map((conta) => conta.banco);
  for (const [id, anterior] of [["transferencia-origem", editando.banco], ["transferencia-destino", editando.bancoDestino]]) {
    const atual = linha.tipo === "transferencia" ? anterior : "";
    const nomes = [...new Set([...contasAtivas, atual].filter(Boolean))];
    preencher(el(id), nomes.map((nome) => [nome, nome]), "Selecione");
    el(id).value = atual || "";
  }
  el("valor").value = editando.centavos ? (editando.centavos / 100).toFixed(2).replace(".", ",") : "";
  el("quitacao").checked = editando.quitacao;
  el("cartao-selecao").dataset.banco = "";
  el("parcelas").value = 1;
  el("excluir").hidden = !linha.versao;
  el("registrar-estorno").hidden = !(estado.config.estornos && linha.versao && linha.revisado && linha.tipo === "despesa" &&
    !linha.quitacao && !ehEncargo(linha));
  el("rascunho").hidden = Boolean(linha.revisado || linha.regra);
  el("favoritar").hidden = Boolean(linha.regra);
  el("confirmar").hidden = Boolean(linha.regra);
  el("recorrente").textContent = linha.regra ? "Salvar recorrência" : "Repetir mensalmente";
  el("confirmar").textContent = linha.revisado ? "Salvar alterações" : "Confirmar";
  el("frase-original").textContent = editando.frase;
  el("frase-original").hidden = !editando.frase;
  progresso("editor", null);
  erroEditor();
  adaptarEditor();
  editor.showModal();
  if (linha.focoValor) el("valor").focus();
}

function adaptarEditor() {
  if (!editando) return;
  const transferencia = el("tipo").value === "transferencia";
  const encargo = ehEncargo(editando);
  const estorno = Boolean(editando.estornoDe);
  for (const id of ["tipo", "meio", "banco-selecao", "banco", "categoria"]) el(id).disabled = encargo || estorno;
  for (const id of ["meio-box", "banco-selecao-box", "categoria-box"]) el(id).hidden = transferencia;
  el("outro-banco").hidden = transferencia || el("banco-selecao").value !== opcaoOutro;
  for (const id of ["transferencia-origem", "transferencia-destino"]) {
    el(id + "-box").hidden = !transferencia;
    el(id).required = transferencia;
  }
  el("rascunho").hidden = transferencia || encargo || estorno || Boolean(editando.revisado || editando.regra);
  for (const id of ["favoritar", "recorrente"]) el(id).hidden = transferencia || encargo || estorno || Boolean(id === "favoritar" && editando.regra);
  const despesa = el("tipo").value === "despesa";
  const credito = el("meio").value === "credito";
  const conta = contasDisponiveis(estado.config).find((item) => chaveBanco(item.banco) === chaveBanco(bancoEditor()));
  const aviso = el("aviso-banco");
  el("quitacao-box").hidden = !despesa || encargo || Boolean(editando.regra || editando.daFrota);
  if (!despesa) el("quitacao").checked = false;
  const podeVincularVeiculo = estado.config.frota && el("veiculo").options.length > 1 && !transferencia && !encargo &&
    !el("quitacao").checked;
  el("veiculo-box").hidden = !podeVincularVeiculo;
  el("veiculo").disabled = !podeVincularVeiculo || estorno;
  el("veiculo").required = podeVincularVeiculo && Boolean(editando.daFrota);
  const seletor = el("cartao-selecao");
  const chave = chaveBanco(bancoEditor());
  const mesmaConta = chave === chaveBanco(editando.banco);
  const cartoes = cartoesDoBanco(conta);
  const anterior = seletor.dataset.banco === chave ? seletor.value :
    mesmaConta ? editando.cartaoId || "" : "";
  preencher(seletor, cartoes.map(({ cartaoId, nomeCartao }) => [cartaoId, nomeCartao || "Cartão principal"]));
  seletor.value = cartoes.some(({ cartaoId }) => cartaoId === anterior) ? anterior : "";
  seletor.dataset.banco = chave;
  const mostraCartao = !transferencia && (credito || el("quitacao").checked) && cartoes.length > 1;
  el("cartao-selecao-box").hidden = !mostraCartao;
  seletor.disabled = !mostraCartao || (mesmaConta && Boolean(editando.faturaAlvo || estorno || (editando.grupo && editando.revisado)));
  const cartao = cartoes.find(({ cartaoId }) => cartaoId === seletor.value);
  aviso.hidden = encargo || !conta || (!conta.arquivado && (!credito || el("quitacao").checked));
  const diaCompra = el("dia").value;
  aviso.textContent = conta?.arquivado ? "Este banco foi excluído da lista de contas ativas." : cartao && diaCompra
    ? "Esta compra entra na fatura que vence em " + dataCurta(faturaDe(diaCompra, cartao).vencimento) + "."
    : cartao ? "Informe a data da compra para identificar a fatura." : "Este banco está cadastrado sem cartão de crédito.";
  if (!transferencia && !despesa && !conta && (chaveBanco(bancoEditor()) !== chaveBanco(editando.banco) ||
      !editando.revisado || editando.tipo !== "entrada" || el("meio").value !== editando.meio)) {
    aviso.hidden = false;
    aviso.textContent = "Ao confirmar, este recebimento entra como dinheiro na Carteira.";
  }
  const alvo = el("fatura-alvo");
  alvo.hidden = (!encargo && !el("quitacao").checked) || !editando.faturaAlvo || !mesmaConta;
  const dataFatura = editando.faturaAlvo && cartao && editando.faturaAlvo !== "abertura"
    ? dataCurta(faturaDaCompetencia(editando.faturaAlvo, cartao).vencimento) : "";
  alvo.textContent = editando.faturaAlvo === "abertura" ? "Pagamento do limite usado ao começar" :
    dataFatura ? (encargo ? "Encargos da fatura com vencimento em " : "Pagamento da fatura com vencimento em ") + dataFatura : "";
  el("parcelas-box").hidden = !despesa || encargo || Boolean(editando.revisado || editando.regra || editando.grupo ||
    el("quitacao").checked || el("meio").value !== "credito");
  if (el("parcelas-box").hidden) el("parcelas").value = 1;
  if (transferencia) {
    aviso.hidden = false;
    aviso.textContent = el("transferencia-origem").options.length < 3
      ? "Cadastre dois bancos em Bancos para registrar uma transferência."
      : "O valor sai do banco de origem e entra no banco de destino.";
  }
}

function bancoEditor() {
  const escolha = el("banco-selecao").value;
  return escolha === opcaoOutro ? el("banco").value.trim() : escolha;
}

function erroEditor(texto = "") {
  el("editor-erro").textContent = texto;
  el("editor-erro").hidden = !texto;
}

function lerEditor(revisado = false, modelo = false) {
  const textoValor = el("valor").value.trim();
  const centavos = textoValor ? lerValor(textoValor) : 0;
  let item = { ...editando, descricao: el("descricao").value.trim(), centavos, dia: el("dia").value,
    tipo: el("tipo").value, meio: el("meio").value, banco: bancoEditor(),
    categoria: el("categoria").value.trim(), quitacao: el("quitacao").checked, revisado,
    veiculoId: el("veiculo-box").hidden ? "" : el("veiculo").value };
  delete item.daFrota;
  if (editando.daFrota && !item.veiculoId) throw new Error("Selecione o veículo deste lançamento.");
  if (item.tipo === "transferencia") {
    const banco = el("transferencia-origem").value;
    const bancoDestino = el("transferencia-destino").value;
    if (!revisado || modelo || !item.descricao || !item.dia || !centavos) {
      throw new Error("Preencha a descrição, a data e um valor maior que zero.");
    }
    if (!banco || !bancoDestino || chaveBanco(banco) === chaveBanco(bancoDestino)) {
      throw new Error("Selecione dois bancos diferentes.");
    }
    return { ...item, meio: "transferencia", banco, bancoDestino, categoria: "", quitacao: false, faturaAlvo: "", cartaoId: "" };
  }
  if (revisado && !item.estornoDe && (!editando.revisado || item.tipo !== editando.tipo ||
      chaveBanco(item.banco) !== chaveBanco(editando.banco) || item.meio !== editando.meio)) {
    item = destinoRecebimento(item, contaDoLancamento(item));
  }
  const cartaoId = item.banco && (item.meio === "credito" || (item.quitacao && !modelo)) ? el("cartao-selecao").value : "";
  if (cartaoId || item.cartaoId) item.cartaoId = cartaoId;
  if (editando.grupo && editando.revisado && (chaveBanco(editando.banco) !== chaveBanco(item.banco) ||
      (editando.cartaoId || "") !== cartaoId || item.meio !== editando.meio)) {
    throw new Error("Mantenha o banco e o cartão originais das parcelas já confirmadas.");
  }
  if ((!item.quitacao && !ehEncargo(editando)) || chaveBanco(item.banco) !== chaveBanco(editando.banco)) item.faturaAlvo = "";
  if (!item.descricao || !item.dia || centavos === null) throw new Error("Confira a descrição, a data e o valor.");
  if (revisado && (!centavos || !item.meio)) throw new Error("Informe um valor maior que zero e a forma de pagamento.");
  if (revisado && ["credito", "debito"].includes(item.meio) && !item.banco) throw new Error("Informe o banco ou cartão.");
  if (revisado && item.quitacao && !item.banco) throw new Error("Selecione o banco da fatura.");
  const compraNova = !editando.revisado || editando.meio !== item.meio || chaveBanco(editando.banco) !== chaveBanco(item.banco);
  if (revisado && compraNova && contaDoLancamento(item)?.arquivado) {
    throw new Error("Escolha um banco ativo ou restaure este banco antes de confirmar.");
  }
  if (revisado && compraNova && !item.quitacao && item.meio === "credito" && contaSemCartao(item)) {
    throw new Error("Cadastre o cartão de crédito desse banco ou escolha outra forma de pagamento.");
  }
  if (modelo) { item.quitacao = false; item.faturaAlvo = ""; }
  return item;
}

function contaDoLancamento(item) {
  return contasDisponiveis(estado.config).find((banco) => chaveBanco(banco.banco) === chaveBanco(item.banco));
}

function contaSemCartao(item) {
  return contaDoLancamento(item)?.credito === false;
}

function acaoEditor(acao) {
  return async () => {
    if (editorOcupado) return;
    editorOcupado = true;
    erroEditor();
    progresso("editor", null);
    const campos = [...el("editor-form").querySelectorAll("button,input,select")].filter((item) => !item.disabled);
    campos.forEach((item) => { item.disabled = true; });
    try { await acao(); }
    catch (erro) {
      erroEditor(erro.message);
      if (!el("envio-editor").hidden) progresso("editor", el("envio-editor-barra").value, "Envio interrompido", { falhou: true });
    }
    finally {
      editorOcupado = false;
      campos.forEach((item) => { item.disabled = false; });
    }
  };
}

async function salvar(revisado) {
  progresso("editor", 0, "Conferindo os dados…");
  const item = lerEditor(revisado);
  if (!revisado && !item.versao) {
    guardarPendencia(item);
    el("editor").close();
    if (!filaVolatil) mensagem(conectado ? "Pendência na fila de sincronização." : "Pendência aguardando a conexão.");
    return;
  }
  if (!conectado) throw new Error("Conecte à planilha para confirmar ou editar.");
  if (item.quitacao && item.faturaAlvo) {
    const conta = contaDoLancamento(item);
    const linhas = estado.lancamentos.filter((linha) => linha.id !== item.id);
    const cartao = cartoesDoBanco(conta).find((credito) => credito.cartaoId === (item.cartaoId || ""));
    const posicao = cartao ? posicaoCartao(cartao, linhas, item.dia) : null;
    const aberto = item.faturaAlvo === "abertura" ? posicao?.inicialEmAberto :
      posicao?.faturas.find((fatura) => fatura.chave === item.faturaAlvo)?.aberto;
    if (!aberto || item.centavos > aberto) throw new Error("Confira a data e o saldo em aberto desta fatura antes de registrar o pagamento.");
  }
  const parcelas = !el("parcelas-box").hidden ? Number(el("parcelas").value) : 1;
  if (!Number.isInteger(parcelas) || parcelas < 1 || parcelas > 48 || (parcelas > 1 && item.centavos < parcelas)) {
    throw new Error("Informe de 1 a 48 parcelas de pelo menos um centavo.");
  }
  const compras = revisado && parcelas > 1 ? await parcelasDe(item, parcelas) : null;
  progresso("editor", 45, "Aguardando resposta da planilha…", { esperando: true });
  if (compras) {
    if (item.versao) {
      const salvo = await api("parcelar/" + item.id, "POST", { versao: item.versao, linhas: compras });
      atualizaLinha(salvo);
    } else await api("lote", "POST", { linhas: compras });
    for (const compra of item.versao ? compras.slice(1) : compras) {
      if (!estado.lancamentos.some((linha) => linha.id === compra.id)) atualizaLinha({ ...compra, versao: 1 });
    }
  } else {
    atualizaLinha(await api(item.versao ? "lancamentos/" + item.id : "lancamentos", item.versao ? "PUT" : "POST", item));
  }
  renderizar();
  progresso("editor", 100, "Salvo na planilha");
  await new Promise((concluir) => setTimeout(concluir, 330));
  el("editor").close();
  mensagem(item.tipo === "transferencia" ? "Transferência registrada. Saldos atualizados." :
    item.quitacao && revisado ? "Pagamento registrado. Limite atualizado." :
    revisado ? "Lançamento confirmado." : "Pendência atualizada.");
}

async function excluir() {
  const item = editando;
  if (!conectado) throw new Error("Conecte à planilha para excluir.");
  const titulo = descricaoLinha(item);
  const transferencia = item.tipo === "transferencia";
  if (!await dialogo(transferencia ? "Excluir transferência?" : "Excluir lançamento?", titulo + " · " + moeda(item.centavos) +
    " · " + dataCurta(item.dia) + (transferencia ? " · " + detalhesPagamento(item) + ". Os dois saldos serão recalculados."
      : ". Você pode restaurar o item em Histórico e lixeira."), [], "Excluir")) return;
  await api("lancamentos/" + item.id, "DELETE", { versao: item.versao });
  estado.lancamentos = estado.lancamentos.filter((linha) => linha.id !== item.id);
  el("editor").close();
  renderizar();
  mensagem("Lançamento excluído.");
}

async function revisarLote() {
  const escolhidos = estado.lancamentos.filter((item) => !item.revisado && selecionados.has(item.id));
  if (!escolhidos.length) throw new Error("Selecione os lançamentos que deseja revisar.");
  if (!conectado) throw new Error("Conecte à planilha para revisar.");
  const categoria = el("lote-categoria").value;
  const meio = el("lote-meio").value;
  const novas = escolhidos.map((item) => destinoRecebimento({ ...item, categoria: categoria || item.categoria || "",
    meio: meio || item.meio, revisado: true }, contaDoLancamento(item)))
    .map((item) => item.cartaoId && item.meio !== "credito" && !item.quitacao ? { ...item, cartaoId: "" } : item);
  if (novas.some((item) => item.meio === "credito" && !item.cartaoId && cartoesDoBanco(contaDoLancamento(item)).length > 1)) {
    throw new Error("Revise individualmente as compras no crédito para selecionar o cartão do banco.");
  }
  if (novas.some((item) => item.faturaAlvo)) {
    throw new Error("Revise os pagamentos de fatura individualmente para conferir o saldo em aberto.");
  }
  if (novas.some((item) => contaDoLancamento(item)?.arquivado)) {
    throw new Error("Há lançamentos em um banco excluído. Escolha um banco ativo ou restaure-o antes de continuar.");
  }
  const incompletas = novas.filter((item) => !item.descricao || !item.centavos || !item.meio ||
    ((item.quitacao || ["credito", "debito"].includes(item.meio)) && !item.banco));
  if (incompletas.length) {
    throw new Error("Complete a descrição, o valor ou o pagamento em " +
      incompletas.slice(0, 3).map(descricaoLinha).join(", ") + " antes de confirmar em lote.");
  }
  if (novas.some((item) => !item.quitacao && item.meio === "credito" && contaSemCartao(item))) {
    throw new Error("Há compras no crédito em um banco sem cartão cadastrado. Revise a forma de pagamento.");
  }
  const detalhes = novas.map((item) => descricaoLinha(item) + " · " + moeda(item.centavos) + " · " + detalhesPagamento(item));
  if (!await dialogo("Confirmar lançamentos em lote?", escolhidos.length + " registros entrarão no saldo e nos relatórios.",
    detalhes, "Confirmar selecionados")) return;
  let feitos = 0;
  try {
    for (const item of novas) {
      atualizaLinha(await api("lancamentos/" + item.id, "PUT", item));
      selecionados.delete(item.id);
      feitos++;
    }
    mensagem(feitos + " lançamentos confirmados.");
  } catch (erro) {
    mensagem(feitos + " confirmados. " + erro.message, true);
  } finally { await atualizar({ silencioso: true }); }
}

async function favoritar() {
  const { descricao, tipo, meio, banco, categoria, cartaoId, veiculoId } = lerEditor(false, true);
  const item = { id: novoId(), descricao, tipo, meio, banco, categoria, centavos: 0, veiculoId, ...(cartaoId ? { cartaoId } : {}) };
  await atualizaConfig("favoritos", (itens) => [...itens, item]);
  el("editor").close();
}

async function recorrente() {
  const { descricao, tipo, meio, banco, categoria, dia, centavos, cartaoId, veiculoId } = lerEditor(false, true);
  if (!centavos) throw new Error("Informe o valor que deve se repetir.");
  const anterior = estado.config.recorrencias.find((item) => item.id === editando.regra);
  const regra = { id: anterior?.id || novoId(), descricao, tipo, meio, banco, categoria, centavos, proxima: dia, veiculoId,
    ...(cartaoId ? { cartaoId } : {}), diaMes: anterior?.proxima === dia ? anterior.diaMes : Number(dia.slice(-2)), ativa: anterior ? anterior.ativa : true };
  if (!anterior && !await dialogo("Criar recorrência mensal?", descricao + " · " + moeda(centavos) + " · primeira data " + dataCurta(dia))) return;
  await atualizaConfig("recorrencias", (itens) => [...itens.filter((item) => item.id !== regra.id), regra]);
  el("editor").close();
}

function registrar(texto) {
  const frase = texto.trim().slice(0, 300);
  if (!frase) return;
  const bancos = [...el("bancos").options].map((item) => item.value);
  const item = interpretar(frase, bancos, hoje());
  item.categoria = sugerirCategoria(item.descricao, estado.lancamentos);
  guardarPendencia({ ...item, id: novoId() });
  el("frase").value = "";
}

function setTema() {
  const selecao = el("tema").value;
  aplicarTema(selecao);
  armazenamento("tema", selecao);
}

const dependenciasGestao = {
  el, criar, estado: () => estado, dialogo, mensagem, atualizaConfig, editar: editor, formulario, hoje, lerValor
};
const renderizarGestao = montarGestao(dependenciasGestao);
const renderizarFrota = montarFrota({ ...dependenciasGestao, conectado: () => conectado });
const renderizarBancos = montarBancos(dependenciasGestao);
const { renderizar: renderizarCarteiraInvestimentos, editarAtivo: editarAplicacao } = montarCarteiraInvestimentos({
  ...dependenciasGestao, api, conectado: () => conectado
});
const renderizarInvestimentos = montarInvestimentos({
  ...dependenciasGestao, conectado: () => conectado
});
const { renderizar: renderizarContasFuturas, editarConta: editarContaFutura } = montarContasFuturas({
  ...dependenciasGestao,
  conectado: () => conectado,
  salvarConta: async (conta) => {
    const salva = await api("contas-futuras", conta.versao ? "PUT" : "POST", conta);
    estado.contasFuturas = [...estado.contasFuturas.filter((item) => item.id !== salva.id), salva];
    if (!conta.versao) el("mes").value = salva.vencimento.slice(0, 7);
    renderizar();
  },
  excluirConta: async ({ id, versao }) => {
    const resposta = await api("contas-futuras", "DELETE", { id, versao });
    estado.contasFuturas = estado.contasFuturas.filter((item) => item.id !== id);
    renderizar();
    return resposta;
  },
  registrarPagamento: async (conta) => {
    const salvo = await api("contas-futuras/pagar", "POST", conta);
    atualizaLinha(salvo);
    renderizar();
    return salvo;
  }
});
const renderizarFaturas = montarCentralFaturas({
  ...dependenciasGestao,
  conectado: () => conectado,
  mostrarContasFuturas: renderizarContasFuturas,
  abrirRelatorio: () => {
    el("relatorio-tipo").value = "faturas";
    navegar("relatorios");
  }
});
el("abrir-planejamento-futuras").addEventListener("click", () => {
  if (el("faturas-mes").value) el("mes").value = el("faturas-mes").value;
  navegar("gestao");
});
el("relatorio-tipo").addEventListener("change", () => navegar("relatorios"));
el("ver-calculo-saldo").addEventListener("click", explicarSaldo);
el("previsao-ver-saldo").addEventListener("click", explicarSaldo);
prepararPaletas(el("menu-paleta"), el("paletas"));
for (const id of ["filtro-meio", "resumo-meio", "lote-meio", "meio"]) {
  preencher(el(id), Object.entries(meios), id === "meio" ? "Selecione" : id === "lote-meio" ? "Manter pagamento" : "Todos");
}
preencher(el("filtro-tipo"), Object.entries(tipos), "Todos");
const conciliacao = montarConciliacao({ el, criar, preencher, estado: () => estado, fila: () => fila, api, atualizar,
  conectado: () => conectado });
preencherListas();
el("mes").value = hoje().slice(0, 7);
const periodoInicial = periodos(el("mes").value);
el("inicio").value = periodoInicial.inicio;
el("fim").value = periodoInicial.fim;
fila = armazenamento(chaveFila) || [];
el("tema").value = armazenamento("tema") || "sistema";
el("tema").addEventListener("change", setTema);
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", setTema);
setTema();

for (const id of ["mes", "inicio", "fim", "grafico-grupo", "grafico-metrica", "relatorio-grupo",
  "filtro-tipo", "filtro-meio", "filtro-banco", "filtro-categoria", "relatorio-escopo", "resumo-inicio", "resumo-fim",
  "resumo-banco", "resumo-meio", "resumo-categoria", "resumo-tipo", "grafico-forma"]) el(id).addEventListener("change", renderizar);
el("resumo-periodo").addEventListener("change", () => {
  if (el("resumo-periodo").value === "custom" && !el("resumo-inicio").value && !el("resumo-fim").value) {
    const { inicio, fim } = periodos(el("mes").value || hoje().slice(0, 7));
    el("resumo-inicio").value = inicio;
    el("resumo-fim").value = fim;
  }
  renderizar();
});
el("resumo-limpar").addEventListener("click", () => {
  el("resumo-periodo").value = "mes";
  for (const campo of ["banco", "meio", "categoria", "tipo"]) el("resumo-" + campo).value = "";
  renderizar();
});
el("resumo-abrir-filtros").addEventListener("click", ({ currentTarget }) => {
  const abrir = currentTarget.getAttribute("aria-expanded") !== "true";
  currentTarget.setAttribute("aria-expanded", String(abrir));
  el("resumo-filtros").hidden = !abrir;
  if (abrir) el("resumo-periodo").focus();
});
el("resumo-ver-faturas").addEventListener("click", () => abrirAgenda());
el("resumo-ver-movimentos").addEventListener("click", () => {
  const atual = hoje();
  abrirRelatorioResumo(filtrosResumo(el, el("mes").value || atual.slice(0, 7), atual));
});
el("ver-lista").addEventListener("click", () => {
  const atual = hoje();
  const resumo = filtrosResumo(el, el("mes").value || atual.slice(0, 7), atual);
  abrirRelatorioResumo(resumo);
});
el("busca").addEventListener("input", renderizar);
el("linhas").addEventListener("change", ({ target }) => {
  if (!target.matches(".col-selecao input")) return;
  const { id, versao } = target.dataset;
  if (target.checked) paraExcluir.set(id, Number(versao));
  else paraExcluir.delete(id);
  atualizarSelecaoExclusao();
});
el("selecionar-lancamentos").addEventListener("change", ({ target }) => {
  paraExcluir.clear();
  if (target.checked) {
    for (const { dataset: { id, versao } } of el("linhas").querySelectorAll(".col-selecao input")) {
      paraExcluir.set(id, Number(versao));
    }
  }
  atualizarSelecaoExclusao();
});
el("excluir-selecionados").addEventListener("click", () =>
  excluirLancamentosSelecionados().catch((erro) => mensagem(erro.message, true)));
const buscaGlobal = el("busca-global");
let aplicacoesBusca = [];
let buscaInvestimentosFalhou = false;

function buscarNoMeuCaixa() {
  const termos = normalizar(el("busca-global-termo").value.trim()).split(/\s+/).filter(Boolean);
  const resultados = el("busca-global-resultados");
  const aviso = el("busca-global-status");
  if (!termos.length) {
    resultados.replaceChildren();
    aviso.textContent = "";
    return;
  }

  const encontrados = [];
  const adicionar = (titulo, tipo, data, centavos, acao, outros = "") => {
    const detalhe = [tipo, data && dataCurta(data), centavos != null && moeda(centavos)].filter(Boolean).join(" · ");
    const texto = normalizar([titulo, detalhe, data, outros, centavos == null ? "" : String(centavos / 100)].join(" "));
    if (termos.every((termo) => texto.includes(termo))) encontrados.push({ titulo, detalhe, acao, data });
  };
  for (const item of estado.lancamentos) {
    adicionar(descricaoLinha(item), item.revisado ? "Lançamento" : "Em revisão", item.dia,
      item.centavos, () => editor(item), [item.banco, item.bancoDestino, item.categoria].join(" "));
  }
  for (const conta of contasDisponiveis(estado.config)) {
    for (const cartao of cartoesDoBanco(conta)) {
      for (const fatura of posicaoCartao(cartao, estado.lancamentos, hoje()).faturas) {
        if (!fatura.total && !fatura.pago) continue;
        adicionar([conta.banco, cartao.nomeCartao].filter(Boolean).join(" · "), "Fatura", fatura.vencimento, fatura.total, () => {
          el("faturas-mes").value = fatura.vencimento.slice(0, 7);
          el("faturas-filtro").value = "todas";
          navegar("faturas");
          el("faturas-banco").value = chaveBanco(conta.banco);
          renderizarFaturas();
        });
      }
    }
  }
  for (const conta of estado.contasFuturas) {
    adicionar(conta.descricao, "Conta futura", conta.vencimento, conta.centavos, () => {
      el("mes").value = conta.vencimento.slice(0, 7);
      navegar("gestao");
      editarContaFutura(conta);
    }, conta.banco);
  }
  for (const ativo of aplicacoesBusca) {
    adicionar(ativo.nome, "Investimento", "", null, () => {
      navegar("investimentos");
      editarAplicacao(ativo);
    }, [ativo.instituicao, ativo.codigo, ativo.tipo].join(" "));
  }

  encontrados.sort((a, b) => b.data.localeCompare(a.data));
  resultados.replaceChildren(...encontrados.slice(0, 30).map(({ titulo, detalhe, acao }) => {
    const botao = criar("button", "btn btn-outline-secondary busca-global-item");
    botao.type = "button";
    botao.append(criar("strong", "", titulo), criar("small", "muted", detalhe));
    botao.addEventListener("click", () => {
      buscaGlobal.close();
      acao();
    });
    return botao;
  }));
  aviso.textContent = (encontrados.length ? encontrados.length + " resultado(s)" : "Nenhum resultado") +
    (encontrados.length > 30 ? " · refine a busca para ver os demais" : "") +
    (buscaInvestimentosFalhou ? " · investimentos indisponíveis" : "");
}

el("abrir-busca-global").addEventListener("click", async () => {
  buscaGlobal.showModal();
  buscarNoMeuCaixa();
  if (!conectado) return;
  try {
    aplicacoesBusca = (await api("investimentos")).filter((item) => item.registro === "ativo");
    buscaInvestimentosFalhou = false;
  } catch { buscaInvestimentosFalhou = true; }
  if (buscaGlobal.open) buscarNoMeuCaixa();
});
el("busca-global-termo").addEventListener("input", buscarNoMeuCaixa);

const ajuda = el("ajuda-dialogo");
el("abrir-ajuda").addEventListener("click", () => {
  el("menu-conta").open = el("menu-paleta").open = false;
  ajuda.showModal();
});
ajuda.addEventListener("click", (evento) => {
  if (evento.target.closest("button[data-view]")) ajuda.close();
});
document.querySelectorAll("[data-view]").forEach((item) => item.addEventListener("click", () => navegar(item.dataset.view)));
el("novo").addEventListener("click", () => editor(view === "carteira" ? { meio: "dinheiro" } : undefined));
el("fechar").addEventListener("click", () => el("editor").close());
el("editor").addEventListener("cancel", (evento) => { if (editorOcupado) evento.preventDefault(); });
for (const id of ["meio", "tipo", "quitacao", "banco", "dia", "cartao-selecao"]) el(id).addEventListener("change", adaptarEditor);
el("banco-selecao").addEventListener("change", () => {
  el("outro-banco").hidden = el("banco-selecao").value !== opcaoOutro;
  if (!el("outro-banco").hidden) el("banco").focus();
  adaptarEditor();
});
el("descricao").addEventListener("change", () => {
  if (!el("categoria").value) el("categoria").value = sugerirCategoria(el("descricao").value, estado.lancamentos);
});
formulario("frase-form", () => registrar(el("frase").value));
el("editor-form").addEventListener("submit", (evento) => { evento.preventDefault(); acaoEditor(() => salvar(true))(); });
el("rascunho").addEventListener("click", acaoEditor(() => salvar(false)));
el("excluir").addEventListener("click", acaoEditor(excluir));
el("registrar-estorno").addEventListener("click", () => {
  const compra = editando;
  el("editor").close();
  editor({ estornoDe: compra.id, tipo: "entrada", dia: hoje(), meio: compra.meio, banco: compra.banco,
    categoria: compra.categoria, cartaoId: compra.cartaoId, veiculoId: compra.veiculoId, descricao: ("Estorno · " + compra.descricao).slice(0, 160), focoValor: true });
});
el("favoritar").addEventListener("click", acaoEditor(favoritar));
el("recorrente").addEventListener("click", acaoEditor(recorrente));
formulario("lote", revisarLote);
el("selecionar-todos").addEventListener("change", () => {
  selecionados.clear();
  if (el("selecionar-todos").checked) estado.lancamentos.filter((item) => !item.revisado).forEach((item) => selecionados.add(item.id));
  listaPendencias();
});
el("csv").addEventListener("click", () => baixarCSV(linhasRelatorio, caixaRelatorio()));
el("imprimir").addEventListener("click", () => imprimir(linhasRelatorio, contextoRelatorio, el("relatorio-impresso"), caixaRelatorio()));
el("pdf").addEventListener("click", async (evento) => {
  const botao = evento.currentTarget;
  botao.disabled = true;
  try { await baixarPDF(linhasRelatorio, contextoRelatorio, caixaRelatorio()); }
  catch { mensagem("O gerador de PDF não carregou. Tente novamente ou use Imprimir.", true); }
  finally { botao.disabled = false; }
});
montarCalculadora(el);
montarBackup({ el, api, estado: () => estado, fila: () => fila, conta: contaAtiva, dialogo, mensagem, atualizar });
const historico = montarHistorico({ el, criar, api, restaurado: (entidade, salvo) => {
  if (entidade === "lancamento") atualizaLinha(salvo);
  else estado.contasFuturas = [...estado.contasFuturas.filter((conta) => conta.id !== salvo.id), salvo];
  renderizar();
} });
const renderizarPrevisao = montarPrevisao({ el, criar, conta: contaAtiva, armazenamento, lerValor, obter: () => view === "inicio" ? {
  contas: contasDisponiveis(estado.config), lancamentos: estado.lancamentos, futuras: estado.contasFuturas,
  recorrencias: estado.config.recorrencias, hoje: hoje(), banco: el("resumo-banco").value, conectado
} : null });
const renderizarAssinaturas = montarAssinaturas({ el, criar, editar: editor, obter: () => ({
  lancamentos: estado.lancamentos, mes: el("mes").value || hoje().slice(0, 7), conectado
}) });
const abrirComprovantes = montarComprovantes({ el, criar, api, dialogo });
el("atalho").addEventListener("click", async () => {
  const endereco = new URL("./atalho.html", location.href).href + "#frase=";
  try {
    await navigator.clipboard.writeText(endereco);
    mensagem("Endereço copiado. Insira o ditado codificado após o último sinal de igual para salvar direto em Revisão.");
  } catch { mensagem(endereco); }
});
window.addEventListener("online", async () => { await atualizar(); await sincronizar(); });
window.addEventListener("offline", () => { conectado = false; atualizarConexao(); renderizar(); });
document.addEventListener("visibilitychange", async () => {
  if (document.hidden || !navigator.onLine) return;
  await atualizar({ silencioso: true });
  await sincronizar();
});
setInterval(async () => {
  if (document.hidden || !navigator.onLine || gravando || enviando || carregando) return;
  if (Date.now() - ultimaFalha < Math.min(60000, intervaloSincronizacao * 2 ** falhas)) return;
  await atualizar({ silencioso: true });
  if (conectado) await sincronizar();
}, intervaloSincronizacao);
configurarVoz({ botao: el("microfone"), cancelar: el("voz-cancelar"), status: el("voz-status"), receber: (texto) => {
  el("frase").value = texto.slice(0, 300);
  el("frase").focus();
} });
function abrirAtalho() {
  const parametros = new URLSearchParams(location.hash.slice(1));
  if (!parametros.has("frase")) return;
  const frase = parametros.get("frase").trim().slice(0, 300);
  history.replaceState(null, "", location.pathname + location.search);
  if (!frase) return;
  navegar("revisao");
  registrar(frase);
}
window.addEventListener("hashchange", abrirAtalho);
navegar("inicio");
abrirAtalho();
await atualizar();
await sincronizar();
