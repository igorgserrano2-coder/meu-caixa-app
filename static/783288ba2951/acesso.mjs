import { conectar } from "./conexao.mjs";

const el = (id) => document.getElementById(id);
const caixa = el("caixa");
const chave = "meu-caixa:token";
let token = "";
let lembrar = false;
let carregouCaixa = false;
let cadastro = false;
let encerrando = false;

function lerToken(tipo) {
  try { return window[tipo].getItem(chave) || ""; }
  catch { return ""; }
}

function armazenarSessao(novoToken, persistir) {
  token = novoToken;
  lembrar = persistir;
  for (const tipo of ["sessionStorage", "localStorage"]) {
    try {
      const memoria = window[tipo];
      if (token && persistir === (tipo === "localStorage")) memoria.setItem(chave, token);
      else memoria.removeItem(chave);
    } catch {
      // A sessão atual continua disponível em memória.
    }
  }
}

function fecharSessao(limparEndereco = false) {
  armazenarSessao("", false);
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

async function abrirCaixa(usuario) {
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

function modoAcesso(ativando) {
  cadastro = ativando;
  el("acesso-titulo").textContent = cadastro ? "Ativar sua conta" : "Entrar";
  el("acesso-instrucao").textContent = cadastro
    ? "Use o código de ativação e defina uma senha de pelo menos 12 caracteres."
    : "Use seu login para abrir o Meu Caixa.";
  el("acesso-enviar").textContent = cadastro ? "Ativar conta" : "Entrar";
  el("acesso-alternar").textContent = cadastro ? "Voltar para Entrar" : "Fazer cadastro inicial";
  el("acesso-campos-cadastro").hidden = !cadastro;
  el("acesso-confirmar").required = cadastro;
  el("acesso-codigo").required = cadastro;
  el("acesso-senha").autocomplete = cadastro ? "new-password" : "current-password";
  el("acesso-senha").minLength = cadastro ? 12 : 1;
  el("acesso-senha").value = "";
  el("acesso-confirmar").value = "";
  el("acesso-codigo").value = "";
  mostrarMensagem("acesso-erro", "");
}

el("acesso-alternar").addEventListener("click", () => {
  modoAcesso(!cadastro);
  el("acesso-usuario").focus();
});

el("acesso-form").addEventListener("submit", async (evento) => {
  evento.preventDefault();
  const enviar = el("acesso-enviar");
  if (enviar.disabled) return;
  const senha = el("acesso-senha").value;
  if (cadastro && senha !== el("acesso-confirmar").value) {
    mostrarMensagem("acesso-erro", "As senhas não coincidem.");
    return;
  }
  enviar.disabled = true;
  el("acesso-alternar").disabled = true;
  mostrarMensagem("acesso-erro", "");
  try {
    const persistir = el("acesso-lembrar").checked;
    const sessao = await requisicao(cadastro ? "acesso/cadastrar" : "acesso/entrar", "POST", {
      usuario: el("acesso-usuario").value, senha, lembrar: persistir,
      ...(cadastro ? { codigo: el("acesso-codigo").value } : {})
    });
    armazenarSessao(sessao.token, persistir);
    el("acesso-form").reset();
    await abrirCaixa(sessao.usuario);
  } catch (erro) {
    mostrarMensagem("acesso-erro", erro.message);
  } finally {
    enviar.disabled = false;
    el("acesso-alternar").disabled = false;
  }
});

el("conta-sair").addEventListener("click", async () => {
  const sair = el("conta-sair");
  sair.disabled = true;
  mostrarMensagem("conta-erro", "");
  try {
    await requisicao("acesso/sair", "POST");
    fecharSessao(true);
  } catch (erro) {
    mostrarMensagem("conta-erro", erro.message);
  } finally {
    sair.disabled = false;
  }
});

const dialogo = el("conta-senha-dialogo");
const salvarSenha = el("conta-senha-salvar");
el("conta-alterar").addEventListener("click", () => {
  el("menu-conta").open = false;
  el("conta-senha-form").reset();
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
    const sessao = await requisicao("acesso/senha", "POST", { senha: el("conta-senha-atual").value, nova, lembrar });
    armazenarSessao(sessao.token, lembrar);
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

window.addEventListener("storage", (evento) => {
  if (!lembrar || evento.key !== chave || evento.oldValue !== token) return;
  if (evento.newValue) token = evento.newValue;
  else fecharSessao(true);
});

async function iniciar() {
  if (caixa.dataset.demo === "sim") return abrirCaixa();
  const persistido = lerToken("localStorage");
  const guardado = persistido || lerToken("sessionStorage");
  if (!guardado) return;
  token = guardado;
  lembrar = Boolean(persistido);
  const enviar = el("acesso-enviar");
  enviar.disabled = true;
  el("acesso-alternar").disabled = true;
  try {
    const sessao = await requisicao("acesso/sessao");
    await abrirCaixa(sessao.usuario);
  } catch (erro) {
    if (erro.codigo !== "SEM_SESSAO") mostrarMensagem("acesso-erro", erro.message);
  } finally {
    enviar.disabled = false;
    el("acesso-alternar").disabled = false;
  }
}

iniciar().catch((erro) => mostrarMensagem("acesso-erro", erro.message));
if ("serviceWorker" in navigator) navigator.serviceWorker.register("./sw.js").catch(() => {});
