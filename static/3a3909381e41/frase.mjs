export const meios = {
  pix: "Pix", dinheiro: "Dinheiro", credito: "Cartão de crédito",
  debito: "Cartão de débito", transferencia: "Transferência", boleto: "Boleto", outro: "Outro"
};

const conhecidos = [
  "Banco do Brasil", "Caixa Econômica", "Banco Inter", "Mercado Pago", "Nubank",
  "Itaú", "Bradesco", "Santander", "C6 Bank", "BTG Pactual", "PicPay", "Sicoob", "Sicredi", "Neon", "Inter"
];
const variantesBanco = {
  nubank: ["nu bank", "nu banque", "nubanque"],
  picpay: ["pic pay"],
  "c6 bank": ["c seis bank", "c6 banco"],
  "banco inter": ["banco inter"],
  inter: ["banco inter"]
};

const numeros = {
  zero: 0, um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7,
  oito: 8, nove: 9, dez: 10, onze: 11, doze: 12, treze: 13, quatorze: 14, catorze: 14,
  quinze: 15, dezesseis: 16, dezessete: 17, dezoito: 18, dezenove: 19, vinte: 20, trinta: 30,
  quarenta: 40, cinquenta: 50, sessenta: 60, setenta: 70, oitenta: 80, noventa: 90,
  cem: 100, cento: 100, duzentos: 200, trezentos: 300, quatrocentos: 400, quinhentos: 500,
  seiscentos: 600, setecentos: 700, oitocentos: 800, novecentos: 900
};
const palavraNumerica = Object.keys(numeros).join("|") + "|mil";
const expressaoNumerica = new RegExp(
  String.raw`\b((?:${palavraNumerica})(?:\s+(?:e\s+)?(?:${palavraNumerica}))*)\s+(?:reais|real)\b`
);

export const normalizar = (texto) => texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export function lerValor(texto) {
  let valor = texto.trim().replace(/^r\$\s*/i, "");
  if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(valor)) valor = valor.replaceAll(".", "");
  if (!/^\d{1,9}([,.]\d{1,2})?$/.test(valor)) return null;
  const [reais, centavos = ""] = valor.split(/[.,]/);
  return Number(reais) * 100 + Number(centavos.padEnd(2, "0"));
}

function lerPorExtenso(texto) {
  let total = 0;
  let parcial = 0;
  for (const palavra of texto.split(/\s+/)) {
    if (palavra === "mil") {
      total += (parcial || 1) * 1000;
      parcial = 0;
    } else if (palavra !== "e") {
      parcial += numeros[palavra];
    }
  }
  return total + parcial;
}

export function interpretar(frase, bancos, dia) {
  const texto = frase.trim().normalize("NFC");
  const chave = normalizar(texto);
  const entrada = /\b(recebi|recebimento|recebido|receber|entrada|entrou)\b/.test(chave);
  const despesa = /\b(paguei|pagamento|gastei|despesa|saida|debito|abastecimento|mercado)\b/.test(chave);
  const sugereEntrada = entrada || (!despesa && /\b(salario|reembolso|vendi)\b/.test(chave));
  let meio = "";
  if (/\bpix\b/.test(chave)) meio = "pix";
  else if (/\bdinheiro\b|\bem especie\b/.test(chave)) meio = "dinheiro";
  else if (/\bcredito\b/.test(chave)) meio = "credito";
  else if (/\bdebito\b/.test(chave)) meio = "debito";
  else if (/\btransferencia\b/.test(chave)) meio = "transferencia";
  else if (/\bboleto\b/.test(chave)) meio = "boleto";

  const valorExplicito = chave.match(/r\$\s*(\d+(?:[.,]\d+)*)|\b(\d+(?:[.,]\d+)*)\s*(?:reais|real)\b/);
  const valorExtenso = !valorExplicito && chave.match(expressaoNumerica);
  const valorSolto = !valorExplicito && !valorExtenso
    && chave.match(/\b(\d+(?:[.,]\d+)*)\s*(?=,?\s*(?:(?:no|na|por|em|via)\s+)?(?:cartao|pix|dinheiro|credito|debito|boleto|transferencia)\b)/);
  const trecho = valorExplicito || valorExtenso || valorSolto;
  let centavos = valorExtenso ? lerPorExtenso(valorExtenso[1]) * 100 : lerValor(trecho?.[1] || trecho?.[2] || "");
  let fimValor = trecho ? trecho.index + trecho[0].length : 0;
  if (trecho && centavos !== null && centavos % 100 === 0 && !valorSolto) {
    const sufixo = chave.slice(fimValor).match(new RegExp(
      String.raw`^\s+e\s+(\d{1,2}|(?:${palavraNumerica})(?:\s+(?:e\s+)?(?:${palavraNumerica}))*)\s+centavos?\b`
    ));
    if (sufixo) {
      const centavosFalados = /^\d+$/.test(sufixo[1]) ? Number(sufixo[1]) : lerPorExtenso(sufixo[1]);
      if (centavosFalados < 100) {
        centavos += centavosFalados;
        fimValor += sufixo[0].length;
      }
    }
  }

  const final = fimValor ? chave.slice(fimValor) : chave;
  const catalogo = [...bancos, ...conhecidos].sort((a, b) => b.length - a.length);
  let banco = "";
  if (meio !== "dinheiro") {
    banco = catalogo.find((nome) => {
      const nomeNormalizado = normalizar(nome);
      return [nomeNormalizado, ...(variantesBanco[nomeNormalizado] || [])].some((variante) => {
        const literal = variante.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        const padrao = new RegExp(`(?:^|[^a-z0-9])${literal}(?:$|[^a-z0-9])`);
        return padrao.test(final);
      });
    }) || "";
    if (!banco && fimValor) {
      const cartao = final.match(/\bcartao(?:\s+(?:de\s+)?(?:credito|debito))?(?:\s+(?:do|da|de))?\s+(.+?)\s*[.!?]*$/);
      if (cartao) banco = texto.slice(fimValor + cartao.index + cartao[0].indexOf(cartao[1])).replace(/[.!?]+$/, "").trim();
    }
  }

  const prefixo = chave.match(/^(?:lancar|lance|registrar|registre|anotar|anote)\s+(?:(?:uma?|o|a)\s+)?/)?.[0].length || 0;
  let descricao = texto.slice(prefixo, trecho ? trecho.index : undefined).replace(/[\s,:;-]+$/, "");
  const verbo = normalizar(descricao).match(/^(?:paguei|gastei|recebi|entrou|entrada|saida|despesa)(?:\s+(?:de\s+)?|$)/);
  if (verbo) descricao = descricao.slice(verbo[0].length);
  if (!descricao && fimValor) {
    const complemento = chave.slice(fimValor).match(/^\s+(?:de|com|em)\s+(.+?)(?:\s+(?:por|via|no|na|em)?\s*(?:pix|cartao|dinheiro|credito|debito)\b|[.!?]*$)/);
    if (complemento) descricao = texto.slice(fimValor + complemento[0].indexOf(complemento[1]), fimValor + complemento[0].indexOf(complemento[1]) + complemento[1].length);
  }
  if (descricao) descricao = descricao[0].toUpperCase() + descricao.slice(1);
  return {
    descricao: descricao.slice(0, 160), centavos: centavos || 0, banco: banco.slice(0, 80),
    meio, tipo: sugereEntrada ? "entrada" : "despesa", dia, frase: texto, revisado: false
  };
}
