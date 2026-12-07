import { WebSocket } from "ws";

const AI_SERVICE_URL = process.env.AI_SERVICE_URL || "http://localhost:8000";
const DEEPGRAM_API_KEY = process.env.DEEPGRAM_API_KEY || "";
const DEEPGRAM_MODEL = process.env.DEEPGRAM_MODEL || "nova-3";

/**
 * Bridges a browser WebSocket to a real-time transcription engine. The browser
 * streams WebM/Opus audio; the proxy relays JSON transcript frames back using a
 * single schema: {isFinal:true, final} for committed text and
 * {isFinal:false, partial} for interim text.
 *
 * Engine selection:
 *   • Deepgram (cloud, primary) when DEEPGRAM_API_KEY is set — higher accuracy,
 *     native interim results, ingests WebM/Opus directly (no ffmpeg).
 *   • Local Whisper service (fallback) otherwise — free / offline.
 *
 * Each browser connection creates its own upstream socket. On a browser
 * reconnect the client replays the WebM header chunk so the fresh upstream
 * decoder can parse the mid-stream audio.
 */
export function createTranscriptionProxy(sessionId, userId, clientWs) {
  return DEEPGRAM_API_KEY
    ? createDeepgramProxy(sessionId, clientWs)
    : createWhisperProxy(sessionId, clientWs);
}

function relayToClient(clientWs, obj) {
  if (clientWs.readyState === 1 /* OPEN */) {
    try {
      clientWs.send(JSON.stringify(obj));
    } catch (err) {
      console.warn("[transcriptionProxy] clientWs send error:", err.message);
    }
  }
}

// Collapse consecutive duplicate words ("okay okay okay" → "okay", "no no no"
// → "no"). Real-time STT engines emit these runs when the mic picks up silence,
// breathing, or background noise, and they otherwise pollute the transcript.
function collapseRepeats(text) {
  if (!text) return "";
  return text
    .split(/\s+/)
    .filter((w, i, a) => i === 0 || w.toLowerCase() !== a[i - 1].toLowerCase())
    .join(" ")
    .trim();
}

// ── Deepgram streaming (primary) ─────────────────────────────────────────────
function createDeepgramProxy(sessionId, clientWs) {
  const params = new URLSearchParams({
    model: DEEPGRAM_MODEL,
    language: "en",
    smart_format: "true",
    punctuate: "true",
    interim_results: "true",
    // Commit a final segment after ~300 ms of silence and emit an UtteranceEnd
    // after ~1 s, so finals land on natural pauses instead of only at stream end.
    endpointing: "300",
    utterance_end_ms: "1000",
    vad_events: "true",
  });
  const url = `wss://api.deepgram.com/v1/listen?${params.toString()}`;

  let dgWs = null;
  let isClosed = false;
  let keepAlive = null;
  let lastFinal = "";
  const pending = [];

  dgWs = new WebSocket(url, { headers: { Authorization: `Token ${DEEPGRAM_API_KEY}` } });

  dgWs.on("open", () => {
    while (pending.length > 0) {
      try {
        dgWs.send(pending.shift());
      } catch (err) {
        console.warn("[transcriptionProxy:deepgram] flush error:", err.message);
      }
    }
    // Deepgram closes idle sockets (~10s). Keep it alive through long pauses.
    keepAlive = setInterval(() => {
      if (dgWs?.readyState === WebSocket.OPEN) {
        try {
          dgWs.send(JSON.stringify({ type: "KeepAlive" }));
        } catch {}
      }
    }, 8000);
  });

  dgWs.on("message", (raw) => {
    let data;
    try {
      data = JSON.parse(raw.toString());
    } catch {
      return;
    }
    const alt = data?.channel?.alternatives?.[0];
    const rawText = alt?.transcript?.trim();
    if (!rawText) return; // empty interim / metadata frames

    const confidence = typeof alt.confidence === "number" ? alt.confidence : 1;
    const text = collapseRepeats(rawText);
    if (!text) return;

    if (data.is_final) {
      // Drop near-zero-confidence noise and exact-duplicate committed segments —
      // these are the "okay okay" / "no no" hallucinations on silence.
      if (confidence < 0.3) return;
      if (text.toLowerCase() === lastFinal.toLowerCase()) return;
      lastFinal = text;
      relayToClient(clientWs, { isFinal: true, final: text });
    } else {
      relayToClient(clientWs, { isFinal: false, partial: text });
    }
  });

  dgWs.on("error", (err) => {
    console.warn("[transcriptionProxy:deepgram] ws error:", err.message);
    relayToClient(clientWs, { error: "transcription_unavailable", detail: err.message });
  });

  dgWs.on("close", (code, reason) => {
    if (keepAlive) {
      clearInterval(keepAlive);
      keepAlive = null;
    }
    // Deepgram rejects a bad key with a 4x0x close before any transcript. Surface
    // it so the UI can fall back instead of silently showing nothing.
    if (!isClosed && code && code !== 1000) {
      console.warn(`[transcriptionProxy:deepgram] closed code=${code} reason=${reason}`);
      relayToClient(clientWs, {
        error: "transcription_unavailable",
        detail: `deepgram_closed_${code}`,
      });
    }
  });

  return {
    push(chunk) {
      if (isClosed) return;
      const buf = Buffer.from(chunk);
      if (dgWs && dgWs.readyState === WebSocket.OPEN) {
        try {
          dgWs.send(buf);
        } catch (err) {
          console.warn("[transcriptionProxy:deepgram] push error:", err.message);
        }
      } else if (pending.length < 512) {
        pending.push(buf);
      }
    },
    end() {
      if (isClosed) return;
      isClosed = true;
      if (keepAlive) {
        clearInterval(keepAlive);
        keepAlive = null;
      }
      try {
        if (dgWs?.readyState === WebSocket.OPEN) {
          dgWs.send(JSON.stringify({ type: "CloseStream" }));
        }
      } catch {}
      try {
        dgWs?.close();
      } catch {}
    },
  };
}

// ── Local Whisper service (fallback) ─────────────────────────────────────────
function createWhisperProxy(sessionId, clientWs) {
  const wsUrl =
    AI_SERVICE_URL.replace(/^http/i, "ws").replace(/\/+$/, "") + "/ws/transcribe";

  let aiWs = null;
  let isClosed = false;
  let lastFinal = "";
  const pending = [];

  aiWs = new WebSocket(wsUrl, { headers: { "X-Session-Id": sessionId || "unknown" } });

  aiWs.on("open", () => {
    while (pending.length > 0) {
      try {
        aiWs.send(pending.shift());
      } catch (err) {
        console.warn("[transcriptionProxy:whisper] flush error:", err.message);
      }
    }
  });

  aiWs.on("message", (data) => {
    // Clean the frame the same way as the Deepgram path: collapse repeated
    // words and drop duplicate committed segments.
    let frame;
    try {
      frame = JSON.parse(data.toString());
    } catch {
      return;
    }
    if (frame.isFinal) {
      const text = collapseRepeats(frame.final);
      if (!text || text.toLowerCase() === lastFinal.toLowerCase()) return;
      lastFinal = text;
      relayToClient(clientWs, { isFinal: true, final: text });
    } else if (frame.partial != null) {
      relayToClient(clientWs, { isFinal: false, partial: collapseRepeats(frame.partial) });
    } else {
      relayToClient(clientWs, frame);
    }
  });

  aiWs.on("error", (err) => {
    console.warn("[transcriptionProxy:whisper] ws error:", err.message);
    relayToClient(clientWs, { error: "transcription_unavailable" });
  });

  aiWs.on("close", () => {});

  return {
    push(chunk) {
      if (isClosed) return;
      const buf = Buffer.from(chunk);
      if (aiWs && aiWs.readyState === WebSocket.OPEN) {
        try {
          aiWs.send(buf);
        } catch (err) {
          console.warn("[transcriptionProxy:whisper] push error:", err.message);
        }
      } else if (pending.length < 512) {
        pending.push(buf);
      }
    },
    end() {
      if (isClosed) return;
      isClosed = true;
      try {
        if (aiWs && aiWs.readyState === WebSocket.OPEN) {
          aiWs.send(JSON.stringify({ type: "end" }));
        }
      } catch {}
      try {
        aiWs?.close();
      } catch {}
    },
  };
}
