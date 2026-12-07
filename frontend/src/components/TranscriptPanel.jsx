import { useRef, useEffect } from "react";
import { IconKeyboard, IconMic, IconAlert, IconPencil } from "./icons.jsx";

export default function TranscriptPanel({
  transcript = "",
  onTranscriptChange,
  partialWord = "",
  isRecording = false,
  wsConnected = false,
  isFallback = false,
  errorMessage = "",
}) {
  const scrollContainerRef = useRef(null);

  // Auto-scroll when new text or partial word arrives during recording
  useEffect(() => {
    if (scrollContainerRef.current && (transcript || partialWord)) {
      scrollContainerRef.current.scrollTop = scrollContainerRef.current.scrollHeight;
    }
  }, [transcript, partialWord]);

  const fullText = (transcript + (partialWord ? " " + partialWord : "")).trim();
  const wordCount = fullText ? fullText.split(/\s+/).filter(Boolean).length : 0;
  const charCount = fullText.length;

  return (
    <div className="surface-quiet p-6 space-y-4">
      {/* Header bar */}
      <div className="flex items-center justify-between gap-3">
        <label className="text-[0.82rem] font-semibold text-ink-soft flex items-center gap-2">
          Your answer
          {wsConnected && isRecording && (
            <span className="chip bg-teal-soft text-teal-ink">
              <span className="w-1.5 h-1.5 rounded-full bg-teal animate-pulse" />
              Live
            </span>
          )}
          {isFallback && (
            <span className="chip bg-saffron-soft text-saffron-ink">
              <IconKeyboard size={13} /> Typing mode
            </span>
          )}
        </label>

        <span className="text-xs text-muted flex items-center gap-1.5">
          {isRecording ? (
            wsConnected ? (
              partialWord ? (
                <span className="text-teal-ink font-medium flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-teal animate-ping" />
                  Transcribing…
                </span>
              ) : (
                <span className="flex items-center gap-1.5"><IconMic size={14} /> Listening…</span>
              )
            ) : isFallback ? (
              <span className="flex items-center gap-1.5"><IconKeyboard size={14} /> Keyboard active</span>
            ) : (
              <span className="text-saffron-ink">Connecting…</span>
            )
          ) : (
            <span>Paused</span>
          )}
        </span>
      </div>

      {/* Error / fallback banner */}
      {errorMessage && (
        <div className="status status-warn text-xs px-3.5 py-2.5 flex items-center gap-2">
          <IconAlert size={15} />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Live transcript view with inline partial words */}
      <div className="relative">
        {isRecording && !isFallback ? (
          <div
            ref={scrollContainerRef}
            className="w-full border border-line rounded-control p-4 text-[0.95rem] h-36 overflow-y-auto bg-field leading-relaxed"
          >
            {transcript ? <span className="text-ink whitespace-pre-wrap">{transcript}</span> : null}

            {partialWord ? (
              <span className="text-muted italic font-medium ml-1 inline-flex items-center">
                {partialWord}
                <span className="inline-block w-[2px] h-4 ml-0.5 bg-coral animate-pulse align-middle" />
              </span>
            ) : null}

            {!transcript && !partialWord && (
              <span className="text-muted italic">
                Start speaking — your words stream here in real time. You can edit below anytime.
              </span>
            )}
          </div>
        ) : (
          <textarea
            className="field text-[0.95rem] h-36 resize-none leading-relaxed"
            placeholder="Type your answer here…"
            value={transcript}
            onChange={(e) => onTranscriptChange?.(e.target.value)}
          />
        )}
      </div>

      {/* Editable fallback / manual correction expansion when recording is live */}
      {isRecording && !isFallback && (
        <details className="text-xs text-muted group">
          <summary className="cursor-pointer font-medium link-coral flex items-center gap-1.5 select-none list-none">
            <IconPencil size={14} /> Edit or type manually
          </summary>
          <div className="mt-3 pt-3 border-t border-line">
            <textarea
              className="field text-xs h-24 resize-none"
              placeholder="Edit your transcribed answer or add more notes…"
              value={transcript}
              onChange={(e) => onTranscriptChange?.(e.target.value)}
            />
          </div>
        </details>
      )}

      {/* Metrics footer */}
      <div className="flex justify-between items-center text-xs text-muted pt-1">
        <span>{wordCount} words</span>
        <span>{charCount} characters</span>
      </div>
    </div>
  );
}
