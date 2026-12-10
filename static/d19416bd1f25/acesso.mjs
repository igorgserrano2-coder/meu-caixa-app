import { conectar } from "./conexao.mjs";
import { aplicarPaleta, aplicarTema } from "./aparencia.mjs";
import { armazenamento } from "./recursos.mjs";

const el = (id) => document.getElementById(id);
const caixa = el("caixa");
const chave = "meu-caixa:token";
const chavePersistente = "meu-caixa:sessao-lembrada";
let token = "";
let lembrarSessao = false;
const botoesSenha = document.querySelectorAll("#acesso .senha-visibilidade");

function mostrarSenha(botao, visivel) {
  el(botao.getAttribute("aria-controls")).type = visivel ? "text" : "password";
  botao.toggleAttribute("data-visivel", visivel);
  botao.setAttribute("aria-label", (visivel ? "Ocultar " : "Mostrar ") + botao.dataset.rotulo);
}

function ocultarSenhas() {
  botoesSenha.forEach((botao) => mostrarSenha(botao, false));
}

botoesSenha.forEach((botao) => {
  botao.addEventListener("click", () => mostrarSenha(botao, !botao.hasAttribute("data-visivel")));
});

function guardarSessao(novoToken) {
  token = novoToken;
  try {
    if (token && lembrarSessao) localStorage.setItem(chavePersistente, token);
    else localStorage.removeItem(chavePersistente);
  } catch {}
}
let segundoFatorAtivo = false;
let carregouCaixa = false;
let modo = "entrar";
let cadastroAberto = false;
let encerrando = false;
export let contaAtiva = "principal";

function limparSessoesAntigas() {
  for (const tipo of ["sessionStorage", "localStorage"]) {
    try { window[tipo].removeItem(chave); }
    catch {}
  }
}

function fecharSessao(limparEndereco = false) {
  lembrarSessao = false;
  guardarSessao("");
  if (carregouCaixa && !encerrando) {
    encerrando = true;
    caixa.hidden = true;
    if (limparEndereco && location.hash) history.replaceState(null, "", location.pathname + location.search);
    location.reload();
  }
}

export const requisicao = conectar(caixa.dataset, () => token, () => fecharSessao());

function mostrarMensagem(id, texto) {
  const campo = el(id);
  campo.textContent = texto;
  campo.hidden = !texto;
}

async function abrirCaixa({ usuario, conta = "principal", mfa = false } = {}) {
  contaAtiva = conta;
  segundoFatorAtivo = mfa;
  carregouCaixa = true;
  el("conta-usuario").textContent = usuario || "";
  el("acesso").hidden = true;
  caixa.hidden = false;
  try {
    await import("./pages.mjs");
  } catch (erro) {
    carregouCaixa = false;
    caixa.hidden = true;
    el("acesso").hidden = false;
    throw erro;
  }
}

function modoAcesso(novoModo) {
  modo = novoModo;
  const recuperando = modo === "recuperar";
  const entrando = modo === "entrar";
  const [titulo, instrucao] = {
    entrar: ["Entrar", "Use seu login para abrir o Meu Caixa."],
    cadastrar: ["Criar conta", "Escolha um login e uma senha de pelo menos 12 caracteres."],
    recuperar: ["Redefinir senha", "Use o código de recuperação que você guardou e escolha uma nova senha de pelo menos 12 caracteres."]
  }[modo];
  el("acesso-titulo").textContent = titulo;
  el("acesso-instrucao").textContent = instrucao;
  el("acesso-enviar").textContent = titulo;
  el("acesso-alternar").textContent = entrando ? "Criar conta" : "Voltar para Entrar";
  el("acesso-alternar").hidden = entrando && !cadastroAberto;
  el("acesso-recuperar").hidden = !entrando;
  el("acesso-lembrar-opcao").hidden = !entrando;
  ocultarSenhas();
  el("acesso-campos-cadastro").hidden = entrando;
  el("acesso-campos-recuperacao").hidden = !recuperando;
  el("acesso-confirmar").required = !entrando;
  el("acesso-codigo").required = recuperando;
  el("acesso-senha-rotulo").textContent = recuperando ? "Nova senha" : "Senha";
  el("acesso-senha").autocomplete = entrando ? "current-password" : "new-password";
  el("acesso-senha").minLength = entrando ? 1 : 12;
  el("acesso-senha").value = "";
  el("acesso-confirmar").value = "";
  el("acesso-codigo").value = "";
  mostrarFator("acesso", false);
  mostrarMensagem("acesso-erro", "");
}

function mostrarFator(prefixo, mostrar) {
  el(prefixo + "-fator-box").hidden = !mostrar;
  const campo = el(prefixo + "-fator");
  campo.required = mostrar;
  campo.value = "";
}

el("acesso-alternar").addEventListener("click", () => {
  modoAcesso(modo === "entrar" ? "cadastrar" : "entrar");
  el("acesso-usuario").focus();
});
el("acesso-recuperar").addEventListener("click", () => {
  modoAcesso("recuperar");
  el("acesso-usuario").focus();
});

function ocuparAcesso(ocupado) {
  for (const id of ["acesso-enviar", "acesso-alternar", "acesso-recuperar"]) {
    el(id).disabled = ocupado;
  }
}

el("acesso-form").addEventListener("submit", async (evento) => {
  evento.preventDefault();
  const enviar = el("acesso-enviar");
  if (enviar.disabled) return;
  const senha = el("acesso-senha").value;
  if (modo !== "entrar" && senha !== el("acesso-confirmar").value) {
    mostrarMensagem("acesso-erro", "As senhas não coincidem.");
    return;
  }
  ocuparAcesso(true);
  mostrarMensagem("acesso-erro", "");
  try {
    const sessao = await requisicao("acesso/" + modo, "POST", {
      usuario: el("acesso-usuario").value, senha, fator: el("acesso-fator").value,
      ...(modo === "recuperar" ? { codigo: el("acesso-codigo").value } : {})
    });
    lembrarSessao = modo === "entrar" && el("acesso-lembrar").checked;
    guardarSessao(sessao.token);
    el("acesso-form").reset();
    ocultarSenhas();
    mostrarFator("acesso", false);
    await abrirCaixa(sessao);
    if (modo === "recuperar") {
      el("menu-conta").open = true;
      mostrarMensagem("conta-status", "Senha redefinida. Gere um novo código de recuperação para um próximo uso.");
    }
  } catch (erro) {
    if (erro.codigo === "SEGUNDO_FATOR") {
      mostrarFator("acesso", true);
      el("acesso-fator").focus();
    }
    mostrarMensagem("acesso-erro", erro.message);
  } finally {
    ocuparAcesso(false);
  }
});

el("conta-sair").addEventListener("click", async () => {
  const sair = el("conta-sair");
  sair.disabled = true;
  mostrarMensagem("menu-conta-erro", "");
  try {
    await requisicao("acesso/sair", "POST");
    fecharSessao(true);
  } catch (erro) {
    mostrarMensagem("menu-conta-erro", erro.message);
  } finally {
    sair.disabled = false;
  }
});

const dialogo = el("conta-senha-dialogo");
const salvarSenha = el("conta-senha-salvar");
el("conta-alterar").addEventListener("click", () => {
  el("menu-conta").open = false;
  el("conta-senha-form").reset();
  mostrarFator("conta-senha", segundoFatorAtivo);
  mostrarMensagem("conta-senha-erro", "");
  mostrarMensagem("conta-status", "");
  dialogo.showModal();
});
el("conta-senha-cancelar").addEventListener("click", () => dialogo.close());
dialogo.addEventListener("cancel", (evento) => { if (salvarSenha.disabled) evento.preventDefault(); });
dialogo.addEventListener("close", () => el("conta-senha-form").reset());
el("conta-senha-form").addEventListener("submit", async (evento) => {
  evento.preventDefault();
  if (salvarSenha.disabled) return;
  const nova = el("conta-senha-nova").value;
  if (nova !== el("conta-senha-confirmar").value) {
    mostrarMensagem("conta-senha-erro", "As senhas não coincidem.");
    return;
  }
  salvarSenha.disabled = true;
  el("conta-senha-cancelar").disabled = true;
  mostrarMensagem("conta-senha-erro", "");
  try {
    const sessao = await requisicao("acesso/senha", "POST", { senha: el("conta-senha-atual").value, nova, fator: el("conta-senha-fator").value });
    guardarSessao(sessao.token);
    dialogo.close();
    el("menu-conta").open = true;
    mostrarMensagem("conta-status", "Senha alterada.");
  } catch (erro) {
    mostrarMensagem("conta-senha-erro", erro.message);
  } finally {
    salvarSenha.disabled = false;
    el("conta-senha-cancelar").disabled = false;
  }
});

const recuperarDialogo = el("conta-recuperacao-dialogo");
const recuperarForm = el("conta-recuperacao-form");
const recuperarResultado = el("conta-recuperacao-resultado");
const recuperarCodigo = el("conta-recuperacao-codigo");
const recuperarGerar = el("conta-recuperacao-gerar");
const recuperarCancelar = el("conta-recuperacao-cancelar");

el("conta-recuperacao").addEventListener("click", () => {
  el("menu-conta").open = false;
  mostrarMensagem("conta-status", "");
  mostrarMensagem("conta-recuperacao-erro", "");
  mostrarMensagem("conta-recuperacao-status", "");
  recuperarForm.hidden = false;
  recuperarResultado.hidden = true;
  mostrarFator("conta-recuperacao", segundoFatorAtivo);
  recuperarDialogo.showModal();
  el("conta-recuperacao-senha").focus();
});
recuperarCancelar.addEventListener("click", () => recuperarDialogo.close());
el("conta-recuperacao-fechar").addEventListener("click", () => recuperarDialogo.close());
recuperarDialogo.addEventListener("cancel", (evento) => { if (recuperarGerar.disabled) evento.preventDefault(); });
recuperarDialogo.addEventListener("close", () => {
  recuperarForm.reset();
  recuperarCodigo.value = "";
});
recuperarForm.addEventListener("submit", async (evento) => {
  evento.preventDefault();
  if (recuperarGerar.disabled) return;
  recuperarGerar.disabled = true;
  recuperarCancelar.disabled = true;
  mostrarMensagem("conta-recuperacao-erro", "");
  try {
    const { codigo } = await requisicao("acesso/codigo-recuperacao", "POST", {
      senha: el("conta-recuperacao-senha").value, fator: el("conta-recuperacao-fator").value
    });
    recuperarCodigo.value = codigo;
    recuperarForm.hidden = true;
    recuperarResultado.hidden = false;
    el("conta-recuperacao-copiar").focus();
  } catch (erro) {
    mostrarMensagem("conta-recuperacao-erro", erro.message);
  } finally {
    recuperarForm.reset();
    recuperarGerar.disabled = false;
    recuperarCancelar.disabled = false;
  }
});
el("conta-recuperacao-copiar").addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(recuperarCodigo.value);
    if (recuperarDialogo.open) mostrarMensagem("conta-recuperacao-status", "Código copiado.");
  } catch {
    if (!recuperarDialogo.open) return;
    recuperarCodigo.select();
    mostrarMensagem("conta-recuperacao-status", "O código foi selecionado. Use a opção Copiar do dispositivo.");
  }
});

const mfaDialogo = el("conta-2fa-dialogo");
const mfaForm = el("conta-2fa-form");
const mfaEnviar = el("conta-2fa-enviar");
const mfaCancelar = el("conta-2fa-cancelar");
const mfaChave = el("conta-2fa-chave");
const mfaReservas = el("conta-2fa-reservas");
el("conta-2fa").addEventListener("click", () => {
  el("menu-conta").open = false;
  mfaForm.hidden = false;
  el("conta-2fa-reserva-box").hidden = true;
  el("conta-2fa-chave-box").hidden = true;
  el("conta-2fa-senha-box").hidden = false;
  el("conta-2fa-senha").required = true;
  mostrarFator("conta-2fa", segundoFatorAtivo);
  mostrarMensagem("conta-2fa-erro", "");
  mfaEnviar.textContent = segundoFatorAtivo ? "Desativar" : "Gerar chave";
  el("conta-2fa-instrucao").textContent = segundoFatorAtivo
    ? "A verificação em duas etapas está ativa. Para desativar, confirme sua senha e um código."
    : "Confirme a senha para adicionar o Meu Caixa ao seu aplicativo autenticador.";
  mfaDialogo.showModal();
});
mfaCancelar.addEventListener("click", () => mfaDialogo.close());
el("conta-2fa-fechar").addEventListener("click", () => mfaDialogo.close());
mfaDialogo.addEventListener("cancel", (evento) => { if (mfaEnviar.disabled) evento.preventDefault(); });
mfaDialogo.addEventListener("close", () => { mfaForm.reset(); mfaChave.value = mfaReservas.value = ""; });
mfaForm.addEventListener("submit", async (evento) => {
  evento.preventDefault();
  if (mfaEnviar.disabled) return;
  mfaEnviar.disabled = mfaCancelar.disabled = true;
  mostrarMensagem("conta-2fa-erro", "");
  const operacao = segundoFatorAtivo ? "desativar" : mfaChave.value ? "confirmar" : "iniciar";
  try {
    const resultado = await requisicao("acesso/2fa-" + operacao, "POST", {
      senha: el("conta-2fa-senha").value, fator: el("conta-2fa-fator").value
    });
    if (operacao === "iniciar") {
      mfaChave.value = resultado.segredo;
      el("conta-2fa-chave-box").hidden = false;
      el("conta-2fa-senha").value = "";
      el("conta-2fa-senha").required = false;
      el("conta-2fa-senha-box").hidden = true;
      mostrarFator("conta-2fa", true);
      el("conta-2fa-instrucao").textContent = "Adicione uma conta baseada em tempo no autenticador. Copie a chave e confirme com o código de seis dígitos.";
      mfaEnviar.textContent = "Confirmar ativação";
      mfaChave.focus();
    } else {
      guardarSessao(resultado.token);
      segundoFatorAtivo = resultado.mfa;
      if (segundoFatorAtivo) {
        mfaChave.value = el("conta-2fa-fator").value = "";
        mfaReservas.value = resultado.reservas.join("\n");
        mfaForm.hidden = true;
        el("conta-2fa-reserva-box").hidden = false;
        mfaReservas.focus();
      } else {
        mfaDialogo.close();
        el("menu-conta").open = true;
        mostrarMensagem("conta-status", "Verificação em duas etapas desativada.");
      }
    }
  } catch (erro) {
    mostrarMensagem("conta-2fa-erro", erro.message);
  } finally {
    mfaEnviar.disabled = mfaCancelar.disabled = false;
  }
});
window.addEventListener("pagehide", () => {
  ocultarSenhas();
  caixa.hidden = true;
});
window.addEventListener("pageshow", (evento) => {
  if (evento.persisted) location.reload();
});

async function iniciar() {
  aplicarPaleta(armazenamento("paleta"));
  aplicarTema(armazenamento("tema") || "sistema");
  limparSessoesAntigas();
  if (caixa.dataset.demo === "sim") return abrirCaixa();
  try { token = localStorage.getItem(chavePersistente) || ""; }
  catch {}
  if (token) {
    try {
      const sessao = await requisicao("acesso/sessao");
      lembrarSessao = true;
      return await abrirCaixa(sessao);
    } catch {
      token = "";
      lembrarSessao = false;
    }
  }
  el("acesso").hidden = false;
  requisicao("acesso/opcoes").then((opcoes) => {
    cadastroAberto = opcoes.cadastroAberto;
    if (modo === "entrar") el("acesso-alternar").hidden = !cadastroAberto;
  }).catch(() => {});
}

iniciar().catch((erro) => mostrarMensagem("acesso-erro", erro.message));
if ("serviceWorker" in navigator) navigator.serviceWorker.register("./sw.js").catch(() => {});
