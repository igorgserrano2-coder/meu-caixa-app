import { baixar, novoId } from "./recursos.mjs";

function codificar(arquivo) {
  return new Promise((resolver, rejeitar) => {
    const leitura = new FileReader();
    leitura.addEventListener("load", () => resolver(String(leitura.result).split(",")[1]), { once: true });
    leitura.addEventListener("error", () => rejeitar(new Error("Não foi possível ler este arquivo.")), { once: true });
    leitura.readAsDataURL(arquivo);
  });
}

export function montarComprovantes({ el, criar, api, dialogo }) {
  const painel = el("comprovantes");
  const campo = el("comprovante-arquivo");
  const status = el("comprovante-status");
  const lista = el("comprovante-lista");
  const adicionar = el("comprovante-adicionar");
  let lancamento = "";
  let envio = null;

  function abrir(item) {
    lancamento = item.versao ? item.id : "";
    painel.hidden = !lancamento;
    painel.open = false;
    campo.value = "";
    status.textContent = "";
    lista.replaceChildren();
  }

  function botao(nome, acao) {
    const item = criar("button", "btn btn-sm btn-outline-secondary", nome);
    item.type = "button";
    item.addEventListener("click", acao);
    return item;
  }

  function renderizar(arquivos, id) {
    lista.replaceChildren(...(arquivos.length ? arquivos.map((arquivo) => {
      const li = criar("li", "historico-linha");
      const info = criar("span", "", arquivo.nome);
      const acoes = criar("div", "comprovante-acoes");
      const dados = { lancamento: id, id: arquivo.id };
      acoes.append(botao("Baixar", () => executar(async () => {
        const salvo = await api("comprovantes/arquivo", "GET", dados);
        const binario = atob(salvo.conteudo);
        const bytes = Uint8Array.from(binario, (caractere) => caractere.charCodeAt(0));
        baixar(salvo.nome, bytes, salvo.tipo);
      })), botao("Remover", () => executar(async () => {
        if (!await dialogo("Remover comprovante?", arquivo.nome + " será removido deste lançamento.", [], "Remover", true)) return;
        await api("comprovantes/arquivo", "DELETE", dados);
        await consultar(id);
      })));
      li.append(info, acoes);
      return li;
    }) : [criar("li", "muted", "Nenhum comprovante anexado.")]));
  }

  async function consultar(id) {
    if (!id) return;
    const arquivos = await api("comprovantes", "GET", { lancamento: id });
    if (lancamento === id && painel.open) renderizar(arquivos, id);
  }

  async function executar(acao) {
    if (envio) return;
    const id = lancamento;
    const campos = [campo, adicionar, ...lista.querySelectorAll("button")];
    for (const elemento of campos) elemento.disabled = true;
    envio = Promise.resolve().then(acao);
    status.textContent = "Aguarde…";
    try {
      await envio;
      if (lancamento === id) status.textContent = "";
    } catch (erro) {
      if (lancamento === id) status.textContent = erro.message;
    } finally {
      envio = null;
      for (const elemento of campos) elemento.disabled = false;
      if (lancamento !== id && painel.open) executar(() => consultar(lancamento));
    }
  }

  painel.addEventListener("toggle", () => {
    if (painel.open && lancamento) executar(() => consultar(lancamento));
  });
  adicionar.addEventListener("click", () => executar(async () => {
    const arquivo = campo.files[0];
    if (!lancamento || !arquivo || arquivo.size > 2 * 1024 * 1024 || arquivo.name.length > 120) {
      throw new Error("Escolha uma foto ou PDF de até 2 MB e com nome de até 120 caracteres.");
    }
    const id = lancamento;
    await api("comprovantes", "POST", { lancamento: id, id: novoId(), nome: arquivo.name, conteudo: await codificar(arquivo) });
    if (id === lancamento) campo.value = "";
    await consultar(id);
  }));
  return abrir;
}
