export function configurarVoz({ botao, cancelar, status, receber }) {
  const Reconhecimento = globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition;
  const podeGravar = Boolean(navigator.mediaDevices?.getUserMedia && globalThis.MediaRecorder && globalThis.Worker);
  let reconhecimento;
  let gravador;
  let sessao = 0;
  let inicio;
  let intervalo;
  let trabalhando = false;
  let gravacao = false;
  let ignorarNativo = /iPad|iPhone|iPod/.test(navigator.userAgent) && podeGravar;
  let transcritor;

  function tela(ativa, texto) {
    gravacao = ativa;
    botao.setAttribute("aria-pressed", String(ativa));
    botao.setAttribute("aria-label", ativa ? "Parar gravação" : "Gravar voz");
    botao.title = ativa ? "Parar gravação" : "Gravar voz";
    cancelar.hidden = !ativa;
    clearInterval(intervalo);
    status.textContent = texto;
    if (ativa) {
      inicio = Date.now();
      intervalo = setInterval(() => {
        const segundos = Math.floor((Date.now() - inicio) / 1000);
        status.textContent = "Gravando · 0:" + String(segundos).padStart(2, "0");
        if (segundos >= 20) parar();
      }, 250);
    }
  }

  function erro(mensagem) {
    tela(false, mensagem + " Você também pode usar o ditado do teclado.");
    trabalhando = false;
  }

  function parar() {
    if (gravador?.state === "recording") gravador.stop();
    else if (reconhecimento) {
      try { reconhecimento.stop(); } catch { erro("Não consegui concluir a gravação."); }
    }
  }

  function transcrever(audio) {
    transcritor ||= new Worker(new URL("./transcrever.worker.mjs", import.meta.url), { type: "module" });
    return new Promise((resolve, reject) => {
      let timer;
      const encerrar = () => {
        clearTimeout(timer);
        transcritor?.removeEventListener("message", evento);
        transcritor?.removeEventListener("error", falha);
      };
      const falha = () => {
        encerrar();
        transcritor?.terminate();
        transcritor = null;
        reject(new Error("Não consegui transcrever agora."));
      };
      const evento = ({ data }) => {
        if (data.progresso !== undefined) {
          status.textContent = data.progresso === true ? "Preparando a transcrição…"
            : "Baixando o modelo de voz · " + data.progresso + "% deste arquivo";
          return;
        }
        encerrar();
        if (data.erro) reject(new Error(data.erro)); else resolve(data.texto);
      };
      timer = setTimeout(falha, 180000);
      transcritor.addEventListener("message", evento);
      transcritor.addEventListener("error", falha);
      transcritor.postMessage(audio, [audio.buffer]);
    });
  }

  async function amostras(blob) {
    const Contexto = globalThis.AudioContext || globalThis.webkitAudioContext;
    const Offline = globalThis.OfflineAudioContext || globalThis.webkitOfflineAudioContext;
    const contexto = new Contexto();
    let buffer;
    try { buffer = await contexto.decodeAudioData(await blob.arrayBuffer()); }
    finally { await contexto.close(); }
    if (buffer.duration < .2) throw new Error("A gravação ficou muito curta.");
    const mono = new Offline(1, Math.ceil(buffer.duration * 16000), 16000);
    const fonte = mono.createBufferSource();
    fonte.buffer = buffer;
    fonte.connect(mono.destination);
    fonte.start();
    const pcm = (await mono.startRendering()).getChannelData(0).slice();
    const janela = 320;
    const atividade = [];
    for (let janelaInicio = 0; janelaInicio < pcm.length; janelaInicio += janela) {
      let energia = 0;
      for (let i = janelaInicio; i < Math.min(pcm.length, janelaInicio + janela); i++) energia += pcm[i] ** 2;
      atividade.push(Math.sqrt(energia / janela));
    }
    const pico = Math.max(...atividade);
    if (pico < .002) throw new Error("Quase não ouvi o áudio. Aproxime-se do microfone.");
    const limiar = Math.max(.001, pico * .07);
    const de = Math.max(0, atividade.findIndex((nivel) => nivel >= limiar) - 8) * janela;
    const ate = Math.min(pcm.length, (atividade.findLastIndex((nivel) => nivel >= limiar) + 12) * janela);
    const trecho = pcm.slice(de, ate);
    const ganho = Math.min(4, Math.max(1, .12 / pico));
    for (let i = 0; i < trecho.length; i++) trecho[i] = Math.max(-1, Math.min(1, trecho[i] * ganho));
    return trecho;
  }

  async function gravar() {
    const id = ++sessao;
    let stream;
    try {
      trabalhando = true;
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, noiseSuppression: true, echoCancellation: true, autoGainControl: true }
      });
      if (id !== sessao) return;
      const recorder = new MediaRecorder(stream);
      const partes = [];
      gravador = recorder;
      recorder.ondataavailable = (evento) => { if (evento.data.size) partes.push(evento.data); };
      recorder.onerror = () => {
        ++sessao;
        stream.getTracks().forEach((track) => track.stop());
        gravador = null;
        erro("Não consegui gravar.");
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((track) => track.stop());
        gravador = null;
        if (id !== sessao) return;
        tela(false, "Transcrevendo… Na primeira vez pode demorar.");
        try {
          const texto = (await transcrever(await amostras(new Blob(partes, { type: recorder.mimeType })))).trim();
          if (!texto) throw new Error("Não consegui entender a gravação.");
          status.textContent = "Confira a frase transcrita antes de salvar para revisão.";
          receber(texto);
        } catch (falha) {
          erro(falha.message || "Não consegui transcrever.");
        } finally {
          trabalhando = false;
        }
      };
      recorder.start();
      tela(true, "Gravando · 0:00");
    } catch {
      stream?.getTracks().forEach((track) => track.stop());
      erro("O microfone não está disponível.");
    } finally {
      if (id !== sessao) stream?.getTracks().forEach((track) => track.stop());
    }
  }

  function ouvir() {
    const id = ++sessao;
    const voz = new Reconhecimento();
    reconhecimento = voz;
    voz.lang = "pt-BR";
    voz.interimResults = true;
    voz.continuous = true;
    let legenda = "";
    let falhou = false;
    voz.onresult = (evento) => {
      legenda = Array.from(evento.results).map((resultado) => resultado[0].transcript).join(" ").trim();
    };
    voz.onerror = () => {
      falhou = true;
      ignorarNativo = podeGravar;
      erro(podeGravar ? "O ditado do navegador falhou. Toque no microfone para tentar a gravação." : "Não consegui ouvir.");
    };
    voz.onend = () => {
      if (reconhecimento === voz) reconhecimento = null;
      if (id !== sessao || falhou) return;
      tela(false, legenda ? "Confira a frase transcrita antes de salvar para revisão." : "Nenhuma fala detectada.");
      trabalhando = false;
      if (legenda) receber(legenda);
    };
    trabalhando = true;
    try { voz.start(); tela(true, "Gravando · 0:00"); }
    catch {
      reconhecimento = null;
      ignorarNativo = podeGravar;
      erro("O reconhecimento de voz não iniciou. Tente novamente.");
    }
  }

  botao.addEventListener("click", () => {
    if (gravacao) return parar();
    if (trabalhando) return;
    if (Reconhecimento && !ignorarNativo) ouvir();
    else if (podeGravar) gravar();
    else erro("O microfone direto não está disponível neste navegador.");
  });
  cancelar.addEventListener("click", () => {
    ++sessao;
    if (gravador?.state === "recording") gravador.stop();
    try { reconhecimento?.abort(); } catch { /* já encerrado */ }
    tela(false, "Gravação cancelada.");
    trabalhando = false;
  });
}
