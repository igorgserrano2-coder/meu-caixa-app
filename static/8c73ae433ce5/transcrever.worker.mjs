let pipelineVoz;

self.addEventListener("message", async ({ data }) => {
  try {
    if (!pipelineVoz) {
      const { env, pipeline } = await import("https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2/dist/transformers.min.js");
      env.allowLocalModels = false;
      env.backends.onnx.wasm.numThreads = 1;
      const opcoes = {
        device: "wasm", dtype: "q8",
        progress_callback: (evento) => {
          if (evento.status === "progress") postMessage({ progresso: Math.round(evento.progress || 0) });
        }
      };
      pipelineVoz = pipeline("automatic-speech-recognition", "Xenova/whisper-base", opcoes)
        .catch(() => pipeline("automatic-speech-recognition", "Xenova/whisper-tiny", opcoes));
    }
    const modelo = await pipelineVoz;
    const resposta = await modelo(data, {
      language: "portuguese", task: "transcribe", return_timestamps: false, num_beams: 2, max_new_tokens: 100
    });
    postMessage({ texto: resposta.text || "" });
  } catch {
    pipelineVoz = null;
    postMessage({ erro: "Não consegui transcrever o áudio neste navegador." });
  }
});
