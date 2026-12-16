import { armazenamento, hoje, novoId, periodos } from "./recursos.mjs";

const vazia = { versao: 0, favoritos: [], recorrencias: [], cartoes: [], orcamentos: [], bancos: [], frota: true, veiculos: [] };

function exemplo() {
  const origem = hoje().slice(0, 7);
  const datas = Array.from({ length: 6 }, (_, i) => periodos(origem, i - 5).inicio);
  const linhas = datas.flatMap((dia, i) => [
    ["Salário", "entrada", 460000, "pix", "Inter", "Renda"],
    ["Mercado", "despesa", 54020 + i * 800, "debito", "Nubank", "Alimentação"],
    ["Aluguel", "despesa", 150000, "pix", "Inter", "Moradia"],
    ["Abastecimento", "despesa", 17000 + i * 1200, "credito", "Nubank", "Transporte"]
  ].map(([descricao, tipo, centavos, meio, banco, categoria]) =>
    ({ id: novoId(), versao: 1, descricao, tipo, centavos, meio, banco, categoria, dia, revisado: true, frase: "" })));
  return { lancamentos: linhas, config: structuredClone(vazia) };
}

function demonstracao() {
  return async (rota, metodo = "GET", corpo = null) => {
    const estado = armazenamento("demonstracao") || exemplo();
    estado.config = { ...vazia, ...estado.config };
    estado.contasFuturas ||= [];
    const historico = armazenamento("historico-demonstracao") || { alteracoes: [], excluidos: [] };
    function registrar(acao, entidade, anterior, atual) {
      const data = new Date().toISOString();
      historico.alteracoes = [{ acao, entidade, anterior, atual, data }, ...historico.alteracoes].slice(0, 100);
      if (acao === "exclusao") historico.excluidos.unshift({ entidade, item: anterior, data });
      armazenamento("historico-demonstracao", historico);
    }
    if (rota === "historico") return historico;
    if (rota === "historico/restaurar") {
      const { entidade, id, versao } = corpo;
      const registro = historico.excluidos.find(({ item, entidade: grupo }) =>
        grupo === entidade && item.id === id && item.versao === versao);
      const lista = entidade === "futura" ? estado.contasFuturas : estado.lancamentos;
      if (!registro || lista.some((item) => item.id === id)) throw new Error("Este item mudou. Atualize o histórico.");
      const restaurado = { ...registro.item, versao: versao + 1 };
      lista.push(restaurado);
      historico.excluidos = historico.excluidos.filter((item) => item !== registro);
      registrar("restauracao", entidade, registro.item, restaurado);
      armazenamento("demonstracao", estado);
      return restaurado;
    }
    if (rota === "backup/atual") return { formato: "meu-caixa", versao: 2, conta: "principal", data: new Date().toISOString(), ...estado };
    if (rota === "backup/lista") return [];
    if (rota === "backup/restaurar") {
      const { config, contasFuturas = [], lancamentos = [], conferir } = corpo;
      const chaves = { bancos: "banco", cartoes: "banco", orcamentos: "categoria", recorrencias: "id", favoritos: "id" };
      const combinar = (atual, importados, chave) => {
        const mapa = new Map(atual.map((item) => [item[chave], item]));
        importados.forEach((item) => { if (!mapa.has(item[chave])) mapa.set(item[chave], { ...item, versao: item.versao ? 1 : undefined }); });
        return [...mapa.values()];
      };
      let configuracoes = 0;
      for (const [campo, chave] of Object.entries(chaves)) {
        const combinado = combinar(estado.config[campo], config?.[campo] || [], chave);
        configuracoes += combinado.length - estado.config[campo].length;
        estado.config[campo] = combinado;
      }
      if (conferir) return { configuracoes };
      const anteriores = { contasFuturas: estado.contasFuturas.length, lancamentos: estado.lancamentos.length };
      estado.contasFuturas = combinar(estado.contasFuturas, contasFuturas, "id");
      estado.lancamentos = combinar(estado.lancamentos, lancamentos, "id");
      if (configuracoes) estado.config.versao++;
      armazenamento("demonstracao", estado);
      return { configuracoes, contasFuturas: estado.contasFuturas.length - anteriores.contasFuturas,
        lancamentos: estado.lancamentos.length - anteriores.lancamentos };
    }
    if (rota === "estado") {
      armazenamento("demonstracao", estado);
      return structuredClone(estado);
    }
    if (rota === "config") {
      if (corpo.versao !== estado.config.versao) throw new Error("As configurações mudaram. Tente novamente.");
      estado.config = { ...corpo, versao: estado.config.versao + 1 };
      armazenamento("demonstracao", estado);
      return estado.config;
    }
    if (rota === "contas-futuras") {
      const atual = estado.contasFuturas.find((item) => item.id === corpo.id);
      if (metodo === "DELETE") {
        if (!atual) return { excluida: false };
        if (atual.versao !== corpo.versao) throw new Error("A conta foi alterada em outro acesso. Atualize a lista.");
        registrar("exclusao", "futura", atual, null);
        estado.contasFuturas = estado.contasFuturas.filter((item) => item.id !== corpo.id);
        armazenamento("demonstracao", estado);
        return { excluida: true };
      }
      if (metodo === "PUT" && (!atual || atual.versao !== corpo.versao)) throw new Error("A conta mudou. Atualize a lista.");
      if (metodo === "POST" && atual) return atual;
      const salvo = { ...corpo, versao: (atual?.versao || 0) + 1 };
      if (atual) registrar("edicao", "futura", atual, salvo);
      estado.contasFuturas = [...estado.contasFuturas.filter((item) => item.id !== salvo.id), salvo];
      armazenamento("demonstracao", estado);
      return salvo;
    }
    if (rota === "contas-futuras/pagar") {
      const contaFutura = corpo.id + "@" + corpo.vencimento;
      const existente = estado.lancamentos.find((item) => item.contaFutura === contaFutura && item.revisado);
      if (existente) return existente;
      const conta = estado.contasFuturas.find((item) => item.id === corpo.id);
      if (!conta || conta.versao !== corpo.versao) throw new Error("A conta mudou. Atualize a lista.");
      const prefixo = conta.meio === "boleto" ? "Boleto pago · " : "Conta paga · ";
      const salvo = { id: novoId(), versao: 1, tipo: "despesa", revisado: true, descricao: prefixo + conta.descricao,
        centavos: conta.centavos, dia: corpo.dia, meio: conta.meio, banco: conta.banco, frase: "", contaFutura };
      estado.lancamentos.push(salvo);
      armazenamento("demonstracao", estado);
      return salvo;
    }
    if (rota === "lancamentos/lote" && metodo === "DELETE") {
      const versoes = new Map(corpo.itens.map(({ id, versao }) => [id, versao]));
      if (estado.lancamentos.some(({ id, versao }) => versoes.has(id) && versoes.get(id) !== versao)) {
        throw new Error("Um lançamento selecionado foi alterado. Confira a lista antes de excluir novamente.");
      }
      const antes = estado.lancamentos.length;
      for (const item of estado.lancamentos.filter(({ id }) => versoes.has(id))) registrar("exclusao", "lancamento", item, null);
      estado.lancamentos = estado.lancamentos.filter(({ id }) => !versoes.has(id));
      armazenamento("demonstracao", estado);
      return { excluidos: antes - estado.lancamentos.length };
    }
    const id = rota.split("/")[1] || corpo?.id;
    const i = estado.lancamentos.findIndex((linha) => linha.id === id);
    let resposta;
    if (rota === "lote" || rota.startsWith("parcelar/")) {
      if (rota.startsWith("parcelar/")) {
        if (i < 0 || estado.lancamentos[i].versao !== corpo.versao) throw new Error("Atualize o lançamento.");
        const anterior = estado.lancamentos[i];
        estado.lancamentos[i] = { ...corpo.linhas[0], versao: corpo.versao + 1 };
        registrar("edicao", "lancamento", anterior, estado.lancamentos[i]);
      }
      let quantidade = 0;
      for (const linha of corpo.linhas) {
        if (estado.lancamentos.some((item) => item.id === linha.id)) continue;
        estado.lancamentos.push({ ...linha, versao: 1 });
        quantidade++;
      }
      resposta = { inseridos: quantidade, repetidos: corpo.linhas.length - quantidade };
    } else if (metodo === "DELETE") {
      if (i < 0 || estado.lancamentos[i].versao !== corpo.versao) throw new Error("Atualize o lançamento.");
      registrar("exclusao", "lancamento", estado.lancamentos[i], null);
      estado.lancamentos.splice(i, 1);
    } else if (metodo === "POST" && i !== -1) {
      return estado.lancamentos[i];
    } else if (metodo === "PUT") {
      if (i < 0 || estado.lancamentos[i].versao !== corpo.versao) throw new Error("Atualize o lançamento.");
      const anterior = estado.lancamentos[i];
      resposta = estado.lancamentos[i] = { ...corpo, versao: corpo.versao + 1 };
      registrar("edicao", "lancamento", anterior, resposta);
    } else {
      resposta = { ...corpo, versao: 1 };
      estado.lancamentos.push(resposta);
    }
    armazenamento("demonstracao", estado);
    return resposta;
  };
}

export function conectar({ api, demo }, tokenAtual = () => "", sessaoInvalida = () => {}) {
  if (demo === "sim") return demonstracao();
  return async (rota, metodo = "GET", corpo = null) => {
    const token = tokenAtual();
    const controle = new AbortController();
    const timer = setTimeout(() => controle.abort(), 25000);
    try {
      let resposta;
      try {
        resposta = await fetch(api, {
          method: "POST",
          credentials: "omit",
          body: JSON.stringify({ rota, metodo, corpo, token, protocolo: 2 }),
          signal: controle.signal
        });
      } catch {
        const erro = new Error("A planilha não respondeu. Confira sua conexão.");
        erro.conexao = true;
        throw erro;
      }
      if (!resposta.ok) {
        const erro = new Error("O serviço da planilha está indisponível.");
        erro.conexao = true;
        throw erro;
      }
      const dados = await resposta.json().catch(() => null);
      if (!dados) {
        const erro = new Error("A planilha respondeu em um formato inesperado.");
        erro.conexao = true;
        throw erro;
      }
      if (dados.erro) {
        if (dados.codigo === "SEM_SESSAO" && token === tokenAtual()) sessaoInvalida();
        throw Object.assign(new Error(dados.erro), { codigo: dados.codigo });
      }
      return dados.dados;
    } finally {
      clearTimeout(timer);
    }
  };
}
