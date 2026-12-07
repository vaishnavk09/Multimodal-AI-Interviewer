import { useEffect, useRef, useState } from "react";
import { useParams, useLocation, Link } from "react-router-dom";
import api from "../api.js";
import TranscriptPanel from "../components/TranscriptPanel.jsx";
import {
  IconCamera,
  IconMic,
  IconRecord,
  IconStop,
  IconRefresh,
  IconCheck,
  IconCheckCircle,
  IconAlert,
  IconArrowRight,
  IconKeyboard,
} from "../components/icons.jsx";

export default function Interview() {
  const { sessionId } = useParams();
  const location = useLocation();

  // ── Interview state ───────────────────────────────────────────────────────
  const [question, setQuestion] = useState(location.state?.firstQuestion || "");
  const [questionNum, setQuestionNum] = useState(1);
  const [maxQuestions, setMaxQuestions] = useState(location.state?.maxQuestions || 5);
  const [transcript, setTranscript] = useState("");
  const [partialWord, setPartialWord] = useState("");
  const [feedback, setFeedback] = useState(null);
  const [done, setDone] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");

  // ── Device / media state ──────────────────────────────────────────────────
  const [deviceCheckDone, setDeviceCheckDone] = useState(false);
  const [checkStep, setCheckStep] = useState("idle"); // idle | testing | ready | error
  const [micLevel, setMicLevel] = useState(0);        // 0-100 for visualizer bar
  const [captureError, setCaptureError] = useState("");
  // Live readiness analysis of the preview feed (face framing + lighting).
  const [frameChecks, setFrameChecks] = useState({
    ready: false,       // all gating checks pass
    faces: 0,           // number of faces detected
    warnings: [],       // human-readable issues to fix
    detectorReady: false, // MediaPipe face detector finished loading
  });

  // ── Recording & WebSocket state ───────────────────────────────────────────
  const [isRecording, setIsRecording] = useState(false);
  const [hasRecorded, setHasRecorded] = useState(false); // a take is captured & ready to submit
  const [recordedBlob, setRecordedBlob] = useState(null);
  const [wsConnected, setWsConnected] = useState(false);
  const [transcriptFallback, setTranscriptFallback] = useState(false);
  const [speechError, setSpeechError] = useState("");

  // ── Refs ──────────────────────────────────────────────────────────────────
  const previewVideoRef = useRef(null);   // pre-check preview
  const liveVideoRef = useRef(null);      // during interview
  const streamRef = useRef(null);         // persists from device check through interview
  const mediaRecorderRef = useRef(null);   // video A/V recorder → submit blob
  const audioRecorderRef = useRef(null);   // audio-only recorder → transcription socket
  const chunksRef = useRef([]);
  const headerChunkRef = useRef(null);   // first MediaRecorder chunk (WebM init segment)
  const wsRef = useRef(null);
  const retryCountRef = useRef(0);
  const analyserRef = useRef(null);
  const micAnimFrameRef = useRef(null);
  const isRecordingRef = useRef(false);
  const audioCtxRef = useRef(null);
  const faceDetectorRef = useRef(null);      // MediaPipe FaceDetector instance
  const analysisTimerRef = useRef(null);     // interval driving frame analysis
  const analysisCanvasRef = useRef(null);    // offscreen canvas for brightness

  // ── Real-time transcription over WebSocket ────────────────────────────────
  // The browser streams WebM/Opus audio to the Node gateway, which relays it to
  // the configured upstream engine (Deepgram when a key is set, else the local
  // Whisper service). Transcript frames come back as {isFinal, final|partial}.
  function connectTranscriptionWS(currSessionId) {
    if (!currSessionId) return;
    closeTranscriptionWS();

    const token = localStorage.getItem("token") || "";
    const apiBase = import.meta.env.VITE_API_URL || "http://localhost:5000/api";
    const wsBase = apiBase.replace(/^http/i, "ws").replace(/\/api\/?$/, "");
    const url = `${wsBase}/ws/transcribe/${currSessionId}?token=${token}`;

    try {
      const ws = new WebSocket(url);
      ws.binaryType = "arraybuffer";

      ws.onopen = () => {
        const isReconnect = retryCountRef.current > 0;
        retryCountRef.current = 0;
        setWsConnected(true);
        setTranscriptFallback(false);
        setSpeechError("");
        // On a reconnect, the server-side decoder is brand new and has not seen
        // the WebM init segment. Replay the captured header chunk first so the
        // mid-stream audio that follows is decodable.
        if (isReconnect && headerChunkRef.current && ws.readyState === WebSocket.OPEN) {
          try {
            ws.send(headerChunkRef.current);
          } catch (err) {
            console.warn("[ws] header replay failed:", err);
          }
        }
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg.error) {
            console.warn("[ws] transcription warning:", msg.error, msg.detail || "");
            // Make the failure visible instead of silently showing nothing, and
            // drop to the editable textarea so the user can still answer.
            setSpeechError(
              "Live transcription is unavailable right now — you can type your answer below."
            );
            setTranscriptFallback(true);
            return;
          }
          if (msg.isFinal) {
            setTranscript((prev) => {
              const clean = msg.final?.trim();
              if (!clean) return prev;
              return prev ? prev.trim() + " " + clean + " " : clean + " ";
            });
            setPartialWord("");
          } else if (msg.partial) {
            setPartialWord(msg.partial);
          }
        } catch (err) {
          console.warn("[ws] parse error:", err);
        }
      };

      ws.onerror = (err) => {
        console.warn("[ws] socket error:", err);
      };

      ws.onclose = (event) => {
        setWsConnected(false);
        if (isRecordingRef.current && event.code !== 1000 && retryCountRef.current < 3) {
          retryCountRef.current += 1;
          setTimeout(() => {
            if (isRecordingRef.current) connectTranscriptionWS(currSessionId);
          }, 1500);
        } else if (retryCountRef.current >= 3) {
          setTranscriptFallback(true);
          setSpeechError("Real-time transcription disconnected — you can type your answer manually.");
        }
      };

      wsRef.current = ws;
    } catch (err) {
      console.warn("[ws] failed to initialize:", err);
      setTranscriptFallback(true);
    }
  }

  function closeTranscriptionWS() {
    if (wsRef.current) {
      try {
        wsRef.current.close(1000, "Normal Closure");
      } catch {}
      wsRef.current = null;
    }
    setWsConnected(false);
    setPartialWord("");
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Cleanup on unmount
  useEffect(() => {
    return () => {
      stopAllMedia();
    };
  }, []);

  function stopAllMedia() {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    closeTranscriptionWS();
    stopFrameAnalysis();
    if (micAnimFrameRef.current) cancelAnimationFrame(micAnimFrameRef.current);
    if (audioCtxRef.current) {
      audioCtxRef.current.close();
      audioCtxRef.current = null;
    }
  }

  // Auto-fetch question if arrived via direct link
  useEffect(() => {
    if (!location.state?.firstQuestion) {
      api.get(`/interview/${sessionId}`).then(({ data }) => {
        if (data.status === "completed") {
          setDone(true);
          setFeedback({ overallScore: data.overallScore, guidance: data.guidance });
        } else if (data.responses?.length > 0) {
          setQuestion(data.responses.at(-1).question);
          setMaxQuestions(data.maxQuestions || 5);
          setQuestionNum(data.responses.length);
        }
      }).catch(console.error);
    }
  }, [sessionId, location.state]);

  // Callback ref that binds the live MediaStream the instant the <video> node
  // mounts, and (re)starts playback. Using a callback ref instead of a one-time
  // effect avoids the race where the effect ran before the element existed —
  // which left the camera showing a grey screen.
  const bindVideo = (ref) => (el) => {
    ref.current = el;
    if (el && streamRef.current) {
      if (el.srcObject !== streamRef.current) el.srcObject = streamRef.current;
      // Always (re)attempt playback — a programmatically assigned srcObject does
      // not reliably autoplay in every browser, which leaves a grey frame.
      el.play?.().catch(() => {});
    }
  };

  // ─────────────────────────────────────────────────────────────────────────
  // PRE-INTERVIEW DEVICE CHECK
  // ─────────────────────────────────────────────────────────────────────────

  async function startDeviceCheck() {
    setCaptureError("");
    setCheckStep("testing");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: true });
      streamRef.current = stream;
      if (previewVideoRef.current) {
        previewVideoRef.current.srcObject = stream;
        previewVideoRef.current.play?.().catch(() => {});
      }

      // Detect "camera on but no picture" (privacy shutter, another app holding
      // the camera, or a disabled track) — this is what produces a grey feed.
      const vTrack = stream.getVideoTracks()[0];
      if (vTrack) {
        const flagNoSignal = () =>
          setCaptureError(
            "Your camera is on but not sending a picture — it may be covered, disabled, or used by another app (Zoom/Teams/Camera). Close other apps and click Re-test."
          );
        if (vTrack.muted) flagNoSignal();
        vTrack.addEventListener("mute", flagNoSignal);
        vTrack.addEventListener("unmute", () => setCaptureError(""));
      }

      startMicLevelMeter(stream);
      setCheckStep("ready");
      // Begin continuous readiness analysis (face framing + lighting).
      startFrameAnalysis();
    } catch (err) {
      setCaptureError("Camera or microphone access was denied. You can still type answers, but AI facial analysis will be limited.");
      setCheckStep("error");
    }
  }

  // Part 1.1: Store AudioContext in ref for later cleanup
  function startMicLevelMeter(stream) {
    try {
      const ctx = new AudioContext();
      audioCtxRef.current = ctx; // store it so it can be closed later
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      analyserRef.current = analyser;

      const data = new Uint8Array(analyser.frequencyBinCount);
      function tick() {
        analyser.getByteFrequencyData(data);
        const avg = data.reduce((a, b) => a + b, 0) / data.length;
        setMicLevel(Math.min(100, Math.round(avg * 2.5)));
        micAnimFrameRef.current = requestAnimationFrame(tick);
      }
      tick();
    } catch {}
  }

  // ── Readiness analysis ──────────────────────────────────────────────────────
  // Loads MediaPipe's FaceDetector (short-range BlazeFace) from CDN once, then
  // analyses the preview feed a few times a second: how many faces, how big and
  // centered the face is, and the scene lighting (overall + face-vs-background
  // for backlight). It never blocks the UI — if the model can't load we fall back
  // to a lighting-only check.
  async function ensureFaceDetector() {
    if (faceDetectorRef.current) return faceDetectorRef.current;
    const CDN = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.8";
    try {
      const vision = await import(/* @vite-ignore */ `${CDN}/vision_bundle.mjs`);
      const { FilesetResolver, FaceDetector } = vision;
      const fileset = await FilesetResolver.forVisionTasks(`${CDN}/wasm`);
      const makeDetector = (delegate) =>
        FaceDetector.createFromOptions(fileset, {
          baseOptions: {
            modelAssetPath:
              "https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite",
            delegate,
          },
          runningMode: "VIDEO",
          minDetectionConfidence: 0.5,
        });
      let detector;
      try {
        detector = await makeDetector("GPU");
      } catch {
        detector = await makeDetector("CPU");
      }
      faceDetectorRef.current = detector;
      setFrameChecks((p) => ({ ...p, detectorReady: true }));
      return detector;
    } catch (err) {
      console.warn("[readiness] face detector unavailable, lighting-only mode:", err?.message);
      setFrameChecks((p) => ({ ...p, detectorReady: true })); // attempt finished
      return null;
    }
  }

  function measureBrightness(video, box) {
    // Downscale to a small canvas for a cheap luminance read.
    const canvas = analysisCanvasRef.current || document.createElement("canvas");
    analysisCanvasRef.current = canvas;
    const W = 160;
    const H = Math.max(1, Math.round((video.videoHeight / video.videoWidth) * W));
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(video, 0, 0, W, H);
    const { data } = ctx.getImageData(0, 0, W, H);

    let total = 0;
    let faceTotal = 0;
    let faceCount = 0;
    let min = 255;
    let max = 0;
    // Face box in downscaled coords (box is in full-res video pixels).
    const fx = box ? (box.originX / video.videoWidth) * W : 0;
    const fy = box ? (box.originY / video.videoHeight) * H : 0;
    const fw = box ? (box.width / video.videoWidth) * W : 0;
    const fh = box ? (box.height / video.videoHeight) * H : 0;

    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const i = (y * W + x) * 4;
        const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
        total += lum;
        if (lum < min) min = lum;
        if (lum > max) max = lum;
        if (box && x >= fx && x <= fx + fw && y >= fy && y <= fy + fh) {
          faceTotal += lum;
          faceCount++;
        }
      }
    }
    const mean = total / (W * H);
    const faceMean = faceCount > 0 ? faceTotal / faceCount : mean;
    // A real camera frame has contrast; a blank/grey "no signal" frame is almost
    // perfectly flat.
    const range = max - min;
    return { mean, faceMean, range };
  }

  async function analyzeFrame() {
    const video = previewVideoRef.current;
    if (!video || video.videoWidth === 0 || video.readyState < 2) return;

    const warnings = [];
    let faces = 0;
    let box = null;

    const detector = faceDetectorRef.current;
    if (detector) {
      try {
        const res = detector.detectForVideo(video, performance.now());
        const dets = res?.detections || [];
        faces = dets.length;
        if (faces >= 1) {
          // Largest detection = primary subject.
          box = dets
            .map((d) => d.boundingBox)
            .sort((a, b) => b.width * b.height - a.width * a.height)[0];
        }
      } catch {
        // transient detector error — skip this tick
      }
    }

    // Lighting (works with or without a face box).
    let mean = 0;
    let faceMean = 0;
    let range = 255;
    try {
      ({ mean, faceMean, range } = measureBrightness(video, box));
    } catch {}

    // ── No-signal check (grey/blank frame) — report this first, since it also
    // explains why no face is found. ──
    if (range < 8) {
      setFrameChecks((p) => ({
        ...p,
        ready: false,
        faces: 0,
        warnings: [
          "No video signal — your camera is on but the image is blank. It may be covered, a privacy shutter may be closed, or another app (Zoom/Teams/Camera) is using it. Close other apps and click Re-test.",
        ],
      }));
      return;
    }

    // ── Framing checks (only when the detector is available) ──
    if (detector) {
      if (faces === 0) {
        warnings.push("No person detected — move into the camera frame.");
      } else if (faces > 1) {
        warnings.push("More than one person is visible — only you should be in frame.");
      } else if (box) {
        const sizeRatio = box.width / video.videoWidth;
        const cx = (box.originX + box.width / 2) / video.videoWidth;
        const cy = (box.originY + box.height / 2) / video.videoHeight;
        if (sizeRatio < 0.14) warnings.push("You look far away — move closer to the camera.");
        else if (sizeRatio > 0.6) warnings.push("You're too close — move back a little.");
        if (cx < 0.3 || cx > 0.7) warnings.push("Center yourself horizontally in the frame.");
        if (cy < 0.25 || cy > 0.75) warnings.push("Adjust the camera so your face is centered vertically.");
      }
    }

    // ── Lighting checks ──
    if (mean < 55) warnings.push("The scene is too dark — add more light facing you.");
    else if (mean > 215) warnings.push("The scene is overexposed — reduce the light or move away from it.");
    // Backlight: face much darker than the overall scene (bright window behind).
    if (box && faces === 1 && mean - faceMean > 45) {
      warnings.push("You appear backlit — put a light in front of you, not behind.");
    }

    // Ready only when a detector confirmed exactly one well-framed, well-lit face.
    const ready = detector ? faces === 1 && warnings.length === 0 : warnings.length === 0;
    setFrameChecks((p) => ({ ...p, ready, faces, warnings }));
  }

  function startFrameAnalysis() {
    stopFrameAnalysis();
    ensureFaceDetector().finally(() => {
      // Run immediately, then a few times a second.
      analyzeFrame();
      analysisTimerRef.current = setInterval(analyzeFrame, 600);
    });
  }

  function stopFrameAnalysis() {
    if (analysisTimerRef.current) {
      clearInterval(analysisTimerRef.current);
      analysisTimerRef.current = null;
    }
  }

  // Tear down the current camera/mic and start the whole check again — useful
  // after the user closes another app that was holding the camera.
  async function retestCamera() {
    stopFrameAnalysis();
    if (micAnimFrameRef.current) cancelAnimationFrame(micAnimFrameRef.current);
    if (audioCtxRef.current) {
      try {
        await audioCtxRef.current.close();
      } catch {}
      audioCtxRef.current = null;
    }
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setMicLevel(0);
    setCaptureError("");
    setFrameChecks({ ready: false, faces: 0, warnings: [], detectorReady: !!faceDetectorRef.current });
    setCheckStep("idle");
    // Small delay so the released camera is actually free before re-requesting.
    setTimeout(() => startDeviceCheck(), 300);
  }

  function proceedToInterview() {
    if (micAnimFrameRef.current) cancelAnimationFrame(micAnimFrameRef.current);
    stopFrameAnalysis();
    // Part 1.1: Close AudioContext from device-check phase
    if (audioCtxRef.current) {
      audioCtxRef.current.close();
      audioCtxRef.current = null;
    }
    setDeviceCheckDone(true);
    // Keep stream alive; bind to live video. Recording does NOT auto-start —
    // the user explicitly presses "Record Answer" so it is clear when the live
    // transcription is actually running.
    setTimeout(() => {
      if (liveVideoRef.current && streamRef.current) {
        liveVideoRef.current.srcObject = streamRef.current;
      }
    }, 100);
  }

  function proceedWithoutCamera() {
    stopAllMedia();
    setDeviceCheckDone(true);
  }

  // ─────────────────────────────────────────────────────────────────────────
  // RECORDING (runs throughout the entire question)
  // ─────────────────────────────────────────────────────────────────────────

  function startRecording() {
    if (!streamRef.current) return;
    // Fresh take: reset everything so the user sees a clean transcript build up.
    chunksRef.current = [];
    headerChunkRef.current = null; // new recording → new WebM header
    setSpeechError("");
    setPartialWord("");
    setTranscript("");
    setRecordedBlob(null);
    setHasRecorded(false);
    setTranscriptFallback(false);
    retryCountRef.current = 0;

    // ── Video recorder: captures the full A/V stream for the submit blob, which
    // the backend uses for facial + prosody scoring. It never touches the socket.
    const videoMime = MediaRecorder.isTypeSupported("video/webm;codecs=vp8,opus")
      ? "video/webm;codecs=vp8,opus"
      : "video/webm";
    const videoRecorder = new MediaRecorder(streamRef.current, { mimeType: videoMime });
    videoRecorder.ondataavailable = (e) => {
      if (e.data.size > 0) chunksRef.current.push(e.data);
    };
    videoRecorder.onstop = () => {
      const blob = chunksRef.current.length
        ? new Blob(chunksRef.current, { type: "video/webm" })
        : null;
      setRecordedBlob(blob);
    };

    // ── Audio-only recorder: THIS is what streams to the transcription engine.
    // Sending audio/webm (Opus) instead of the VP8 video keeps the socket tiny
    // (~2–3 KB per 250 ms vs. hundreds of KB) and lets Deepgram / Whisper decode
    // the stream cleanly. Feeding video into an audio API was the core bug.
    const audioTracks = streamRef.current.getAudioTracks();
    if (audioTracks.length === 0) {
      // Camera but no mic — record video for scoring, but there's nothing to
      // transcribe, so fall back to typing.
      setSpeechError("No microphone detected — please type your answer below.");
      setTranscriptFallback(true);
    } else {
      const audioStream = new MediaStream(audioTracks);
      const audioMime = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
        ? "audio/webm;codecs=opus"
        : "audio/webm";
      const audioRecorder = new MediaRecorder(audioStream, { mimeType: audioMime });
      audioRecorder.ondataavailable = (e) => {
        if (e.data.size > 0) {
          // First chunk carries the WebM init segment; keep it to replay after a
          // transcription-socket reconnect.
          if (!headerChunkRef.current) headerChunkRef.current = e.data;
          if (wsRef.current?.readyState === WebSocket.OPEN) {
            wsRef.current.send(e.data);
          }
        }
      };
      audioRecorder.start(250); // 250 ms timeslice → responsive live transcription
      audioRecorderRef.current = audioRecorder;
    }

    videoRecorder.start(1000); // blob only — a coarse timeslice is fine here
    mediaRecorderRef.current = videoRecorder;
    isRecordingRef.current = true;
    setIsRecording(true);

    connectTranscriptionWS(sessionId);
  }

  // Stop both recorders, close the socket, and resolve once the final blob is
  // actually available. Marks the take as captured so it can be submitted.
  function stopRecording() {
    return new Promise((resolve) => {
      isRecordingRef.current = false;
      setIsRecording(false);
      closeTranscriptionWS();

      const audioRec = audioRecorderRef.current;
      if (audioRec && audioRec.state !== "inactive") {
        try {
          audioRec.stop();
        } catch {}
      }
      audioRecorderRef.current = null;

      const videoRec = mediaRecorderRef.current;
      const buildBlob = () =>
        chunksRef.current.length > 0
          ? new Blob(chunksRef.current, { type: "video/webm" })
          : null;

      const finish = (blob) => {
        setRecordedBlob(blob);
        setHasRecorded(true);
        resolve(blob);
      };

      if (!videoRec || videoRec.state === "inactive") {
        finish(buildBlob());
        return;
      }
      videoRec.onstop = () => finish(buildBlob());
      try {
        videoRec.stop();
      } catch {
        finish(buildBlob());
      }
    });
  }

  // ─────────────────────────────────────────────────────────────────────────
  // SUBMIT ANSWER
  // ─────────────────────────────────────────────────────────────────────────

  async function handleSubmit(e) {
    e.preventDefault();
    setSubmitting(true);
    setSubmitError("");

    // Normally the user has already pressed Stop, so a blob is ready. If they hit
    // Submit while still recording, stop first and wait for the final blob.
    let blob = recordedBlob;
    if (isRecordingRef.current) {
      blob = await stopRecording();
    }

    try {
      const formData = new FormData();
      const finalTranscript = (transcript + (partialWord ? " " + partialWord : "")).trim();
      if (finalTranscript) formData.append("transcript", finalTranscript);
      if (blob) formData.append("video", blob, "answer.webm");

      const { data } = await api.post(`/interview/${sessionId}/respond`, formData);

      if (data.done) {
        setDone(true);
        setFeedback({ overallScore: data.overallScore, guidance: data.guidance });
        stopAllMedia();
      } else {
        setQuestion(data.nextQuestion);
        setQuestionNum((n) => n + 1);
        setFeedback({ lastScore: data.lastScore });
        setTranscript("");
        setPartialWord("");
        setSpeechError("");
        setRecordedBlob(null);
        setHasRecorded(false);
        chunksRef.current = [];
        retryCountRef.current = 0;
        setTranscriptFallback(false);
        // Do NOT auto-record — the user presses "Record Answer" for the next one.
      }
    } catch (err) {
      console.error(err);
      // Surface the failure and let the user retry — the recorded blob and
      // transcript are preserved so a resubmit does not lose their answer.
      setSubmitError(
        err?.response?.data?.message ||
          "Couldn't submit your answer. Check your connection and try again."
      );
    } finally {
      setSubmitting(false);
    }
  }

  // ─────────────────────────────────────────────────────────────────────────
  // RENDER: Pre-Interview Device Check
  // ─────────────────────────────────────────────────────────────────────────

  if (!deviceCheckDone && !done) {
    return (
      <div className="interview-page max-w-xl mx-auto mt-12 px-5">
        <div className="surface p-7 sm:p-8 space-y-6">
          <div>
            <h1 className="headline text-[1.75rem]">Pre-interview check</h1>
            <p className="text-muted text-[0.92rem] mt-1.5 measure">
              A quick look at your camera, microphone, and framing before you begin. Prefer to type? You can skip this entirely.
            </p>
          </div>

          {/* Camera preview */}
          <div className="rounded-card overflow-hidden h-60 flex items-center justify-center relative" style={{ background: "var(--ink)" }}>
            {checkStep !== "idle" ? (
              <>
                <video
                  ref={bindVideo(previewVideoRef)}
                  autoPlay
                  playsInline
                  muted
                  onLoadedMetadata={(e) => e.currentTarget.play?.().catch(() => {})}
                  className="w-full h-full object-cover transform -scale-x-100"
                />
                {checkStep === "ready" && frameChecks.warnings.length > 0 && (
                  <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 to-transparent p-3">
                    <p className="text-white text-xs font-semibold text-center flex items-center justify-center gap-1.5">
                      <IconAlert size={14} /> {frameChecks.warnings[0]}
                    </p>
                  </div>
                )}
                {checkStep === "ready" && frameChecks.ready && (
                  <div className="absolute bottom-2.5 left-2.5 chip text-white font-semibold px-2.5 py-1" style={{ background: "rgba(12,129,121,0.92)" }}>
                    <IconCheck size={13} /> Looking good
                  </div>
                )}
              </>
            ) : (
              <div className="text-center p-4">
                <span className="grid place-items-center w-12 h-12 mx-auto mb-4 rounded-full" style={{ background: "rgba(255,255,255,0.08)", color: "#aebfbb" }}>
                  <IconCamera size={24} />
                </span>
                <button onClick={startDeviceCheck} className="btn btn-primary px-5 py-2.5 text-sm">
                  <IconCamera size={17} /> Test camera &amp; mic
                </button>
              </div>
            )}
          </div>

          {captureError && (
            <div className="status status-warn text-xs px-3.5 py-2.5 flex items-start justify-between gap-3">
              <span className="flex items-start gap-2"><IconAlert size={15} className="shrink-0 mt-px" /> {captureError}</span>
              <button type="button" onClick={retestCamera} className="shrink-0 link-coral font-semibold">
                Re-test
              </button>
            </div>
          )}

          {/* Mic level visualizer */}
          {checkStep === "ready" && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs text-muted font-medium">
                <span className="flex items-center gap-1.5"><IconMic size={14} /> Microphone level</span>
                <span className={micLevel > 10 ? "text-teal-ink font-semibold flex items-center gap-1" : "text-muted"}>
                  {micLevel > 10 ? (<><IconCheck size={13} /> Audio detected</>) : "Speak to test…"}
                </span>
              </div>
              <div className="w-full bg-wash rounded-full h-2.5 overflow-hidden">
                <div className="h-full rounded-full transition-all duration-100" style={{ width: `${micLevel}%`, background: "var(--teal)" }} />
              </div>
            </div>
          )}

          {/* Readiness: framing + lighting checks */}
          {checkStep === "ready" && (
            <div className={`text-xs status px-3.5 py-3 ${frameChecks.ready ? "status-good" : "status-warn"}`}>
              <div className="flex items-center gap-2 font-semibold">
                {frameChecks.ready ? <IconCheckCircle size={15} /> : <IconAlert size={15} />}
                {frameChecks.ready
                  ? "You're well framed and lit — ready to start."
                  : "Adjust the following before starting:"}
                {!frameChecks.detectorReady ? (
                  <span className="ml-auto font-normal text-[11px] opacity-70">loading detector…</span>
                ) : (
                  !frameChecks.ready && (
                    <button type="button" onClick={retestCamera} className="ml-auto underline font-semibold text-[11px] hover:opacity-80">
                      Re-test camera
                    </button>
                  )
                )}
              </div>
              {!frameChecks.ready && frameChecks.warnings.length > 0 && (
                <ul className="mt-2 space-y-1 list-disc list-inside font-normal">
                  {frameChecks.warnings.map((w, i) => (<li key={i}>{w}</li>))}
                </ul>
              )}
              {!frameChecks.detectorReady && frameChecks.warnings.length === 0 && (
                <p className="mt-1 font-normal text-[11px] opacity-80">
                  Face detection is loading — lighting is still being checked.
                </p>
              )}
              {frameChecks.detectorReady && !faceDetectorRef.current && (
                <p className="mt-1 font-normal text-[11px] opacity-80">
                  Face detection unavailable — checking lighting only.
                </p>
              )}
            </div>
          )}

          <div className="flex gap-3 pt-1">
            {checkStep === "ready" && (
              frameChecks.ready ? (
                <button onClick={proceedToInterview} className="btn btn-primary flex-1 py-3 text-sm">
                  <IconCheck size={17} /> Start interview
                </button>
              ) : (
                <button onClick={proceedToInterview} className="btn flex-1 py-3 text-sm" style={{ background: "var(--saffron)", color: "#3c2b06" }}>
                  Start anyway <IconArrowRight size={16} />
                </button>
              )
            )}
            <button onClick={proceedWithoutCamera} className="btn btn-ghost flex-1 py-3 text-sm">
              <IconKeyboard size={16} /> Skip — type answers
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ─────────────────────────────────────────────────────────────────────────
  // RENDER: Session Complete
  // ─────────────────────────────────────────────────────────────────────────

  if (done) {
    const score = feedback?.overallScore ?? 0;
    const scoreLabel = score >= 75 ? "Excellent" : score >= 50 ? "Solid" : "Needs work";
    const scoreColor = score >= 75 ? "text-teal" : score >= 50 ? "text-saffron-ink" : "text-danger";

    return (
      <div className="interview-page max-w-lg mx-auto mt-16 px-5">
        <div className="surface p-8 sm:p-10 space-y-6">
          <h1 className="headline text-[1.9rem]">Interview complete — here's how it went.</h1>

          <div className="flex items-end gap-4 py-2">
            <p className={`font-display text-[4.5rem] leading-none font-semibold ${scoreColor}`} style={{ letterSpacing: "-0.045em" }}>
              {score}<span className="text-[1.6rem] text-muted font-sans font-normal">/100</span>
            </p>
            <p className="text-sm text-ink-soft pb-2.5">
              <span className="font-semibold text-ink block">{scoreLabel}</span>
              Multimodal performance score
            </p>
          </div>

          {feedback?.guidance && (
            <div className="rounded-control bg-wash px-4 py-3.5 text-sm text-ink-soft leading-relaxed">
              <span className="font-semibold text-ink block mb-1">Key recommendation</span>
              {feedback.guidance}
            </div>
          )}

          <div className="flex gap-3 pt-1">
            <Link to="/history" className="btn btn-primary px-5 py-2.5 text-sm flex-1">
              View your progress <IconArrowRight size={16} />
            </Link>
            <Link to="/" className="btn btn-ghost px-5 py-2.5 text-sm">
              New session
            </Link>
          </div>
        </div>
      </div>
    );
  }

  // ─────────────────────────────────────────────────────────────────────────
  // RENDER: Active Interview
  // ─────────────────────────────────────────────────────────────────────────

  const fullText = (transcript + (partialWord ? " " + partialWord : "")).trim();
  const hasText = fullText.length > 0;
  // Submit is allowed once a take is captured (camera mode) or, in text-only
  // mode, as soon as something is typed.
  const canSubmit = !submitting && (hasRecorded || (!streamRef.current && hasText));

  return (
    <div className="interview-page max-w-5xl mx-auto px-5 sm:px-8 py-8">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">

        {/* LEFT: Camera Monitor */}
        <div className="md:col-span-1 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-[0.82rem] font-semibold text-ink-soft">Live camera</span>
            {isRecording && (
              <span className="flex items-center gap-1.5 text-danger text-xs font-semibold">
                <span className="w-2 h-2 rounded-full bg-danger animate-pulse" />
                Recording
              </span>
            )}
          </div>

          {/* Camera feed — always visible during interview */}
          <div className="rounded-card overflow-hidden aspect-video relative" style={{ background: "var(--ink)" }}>
            {streamRef.current ? (
              <video
                ref={bindVideo(liveVideoRef)}
                autoPlay
                playsInline
                muted
                onLoadedMetadata={(e) => e.currentTarget.play?.().catch(() => {})}
                className="w-full h-full object-cover transform -scale-x-100"
              />
            ) : (
              <div className="flex items-center justify-center h-full">
                <p className="text-xs flex items-center gap-1.5" style={{ color: "#8ea09b" }}>
                  <IconKeyboard size={15} /> No camera — text mode
                </p>
              </div>
            )}
            {/* Monitoring badge */}
            {streamRef.current && (
              <div className="absolute top-2.5 left-2.5 chip text-white px-2.5 py-1" style={{ background: "rgba(0,0,0,0.5)" }}>
                <IconCamera size={13} /> Monitoring
              </div>
            )}
          </div>

          {/* Speech activity indicator */}
          <div className={`text-xs flex items-center gap-2 px-3 py-2.5 rounded-control border transition-all ${
            partialWord || (isRecording && micLevel > 15)
              ? "bg-teal-soft text-teal-ink border-transparent"
              : "bg-paper text-muted border-line"
          }`}>
            <span className={`w-2 h-2 rounded-full ${partialWord || (isRecording && micLevel > 15) ? "bg-teal animate-pulse" : "bg-line-strong"}`} />
            {partialWord
              ? "Speaking — live transcribing"
              : isRecording && micLevel > 15
              ? "Voice detected"
              : "Listening…"}
          </div>

          {/* Progress */}
          <div className="surface-quiet p-3.5 text-xs">
            <div className="flex justify-between text-muted mb-2">
              <span>Progress</span>
              <span className="font-semibold text-ink">Question {questionNum} of {maxQuestions}</span>
            </div>
            <div className="w-full bg-wash rounded-full h-1.5">
              <div
                className="h-full rounded-full transition-all"
                style={{ width: `${(questionNum / maxQuestions) * 100}%`, background: "var(--coral)" }}
              />
            </div>
          </div>

          {/* Previous question score */}
          {feedback?.lastScore != null && (
            <div className="surface-quiet p-3.5 text-center">
              <p className="text-xs text-muted">Previous answer</p>
              <p className={`font-display text-[1.8rem] leading-none font-semibold mt-1 ${
                feedback.lastScore >= 75 ? "text-teal" :
                feedback.lastScore >= 50 ? "text-saffron-ink" : "text-danger"
              }`} style={{ letterSpacing: "-0.03em" }}>
                {feedback.lastScore}<span className="text-xs text-muted font-sans font-normal">/100</span>
              </p>
            </div>
          )}
        </div>

        {/* RIGHT: Question + Answer */}
        <div className="md:col-span-2 space-y-5">
          {/* Question card */}
          <div className="surface-quiet p-6 space-y-3">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs font-semibold text-muted">
                Question {questionNum} of {maxQuestions}
              </span>
              {transcriptFallback && (
                <span className="chip bg-saffron-soft text-saffron-ink">Typing mode</span>
              )}
            </div>
            <h1 className="font-display text-[1.45rem] font-semibold text-ink leading-snug" style={{ letterSpacing: "-0.02em" }}>
              {question || "Loading question…"}
            </h1>
          </div>

          {/* Answer area with real-time TranscriptPanel */}
          <div className="space-y-4">
            <TranscriptPanel
              transcript={transcript}
              onTranscriptChange={setTranscript}
              partialWord={partialWord}
              isRecording={isRecording}
              wsConnected={wsConnected}
              isFallback={transcriptFallback}
              errorMessage={speechError}
            />

            {/* Record / Stop / Submit flow. In camera mode the user explicitly
                controls recording so it's obvious when live transcription runs.
                In text-only mode (no stream) we just show Submit. */}
            {streamRef.current ? (
              !isRecording && !hasRecorded ? (
                <button onClick={startRecording} className="btn btn-primary w-full py-3.5 text-sm">
                  <IconRecord size={15} /> Record answer
                </button>
              ) : isRecording ? (
                <button onClick={() => stopRecording()} className="btn btn-danger w-full py-3.5 text-sm">
                  <IconStop size={15} /> Stop recording
                </button>
              ) : (
                <div className="flex gap-3">
                  <button onClick={handleSubmit} disabled={!canSubmit} className="btn btn-primary flex-1 py-3 text-sm">
                    {submitting ? (
                      <span className="flex items-center justify-center gap-2">
                        <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                        Analyzing…
                      </span>
                    ) : (
                      <>Submit answer <IconArrowRight size={16} /></>
                    )}
                  </button>
                  <button onClick={startRecording} disabled={submitting} className="btn btn-ghost px-4 py-3 text-sm">
                    <IconRefresh size={15} /> Re-record
                  </button>
                </div>
              )
            ) : (
              <button onClick={handleSubmit} disabled={!canSubmit} className="btn btn-primary w-full py-3 text-sm">
                {submitting ? (
                  <span className="flex items-center justify-center gap-2">
                    <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    Analyzing…
                  </span>
                ) : (
                  <>Submit answer <IconArrowRight size={16} /></>
                )}
              </button>
            )}

            {submitError && (
              <div className="status status-bad text-xs px-3.5 py-2.5 flex items-center gap-2">
                <IconAlert size={15} /> {submitError}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
