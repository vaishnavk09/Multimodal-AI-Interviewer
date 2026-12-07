# InterviewCoach — Complete Project Guide

*A full walkthrough of the Multimodal AI Interviewer for anyone joining the team.
No prior knowledge of the codebase assumed. Read top to bottom once, then use it as a reference.*

Last updated: 2026-12-06 · Branch: `master`

---

## Table of contents

1. [What the product does](#1-what-the-product-does)
2. [Words you need to know](#2-words-you-need-to-know)
3. [The four services](#3-the-four-services)
4. [Repository map](#4-repository-map)
5. [Data model](#5-data-model)
6. [Journey 1 — Sign up and log in](#6-journey-1--sign-up-and-log-in)
7. [Journey 2 — Resume upload and parsing](#7-journey-2--resume-upload-and-parsing)
8. [Journey 3 — Starting an interview](#8-journey-3--starting-an-interview)
9. [Journey 4 — The pre-interview device check](#9-journey-4--the-pre-interview-device-check)
10. [Journey 5 — Live speech-to-text](#10-journey-5--live-speech-to-text)
11. [Journey 6 — Submitting an answer and scoring it](#11-journey-6--submitting-an-answer-and-scoring-it)
12. [Journey 7 — Finishing and reviewing history](#12-journey-7--finishing-and-reviewing-history)
13. [The scoring rules in full](#13-the-scoring-rules-in-full)
14. [HTTP API reference](#14-http-api-reference)
15. [WebSocket protocol](#15-websocket-protocol)
16. [Configuration and secrets](#16-configuration-and-secrets)
17. [Running the stack](#17-running-the-stack)
18. [What happens when things break](#18-what-happens-when-things-break)
19. [Known gaps and the roadmap](#19-known-gaps-and-the-roadmap)
20. [Where to start as a new contributor](#20-where-to-start-as-a-new-contributor)

---

## 1. What the product does

InterviewCoach is a **mock-interview practice web app**. A user sits in front of a laptop with a
camera and microphone, answers interview questions out loud, and gets scored feedback on both
**what they said** and **how they said it**.

One practice run, in plain language:

1. The user signs up and lands on the dashboard.
2. They optionally upload a resume, pick a domain (e.g. Software Engineering), a target role,
   an experience level, and paste a job description.
3. The app runs a **device check**: is the camera actually sending a picture, is the face
   centered, is the lighting usable, does the microphone register sound.
4. The interview begins. An AI interviewer asks one question at a time. Questions follow a
   plan — intro, then experience, then technical, then behavioural, then closing — and the AI
   may ask a **follow-up** that digs into the previous answer instead of moving on.
5. While the user speaks, their words appear on screen live (speech-to-text streaming).
   They press Stop, review or edit the text, and submit.
6. For each answer the system produces four numbers out of 100:
   - **Content** — is the answer relevant, correct, deep, structured?
   - **Facial** — eye contact, face visibility, head stability.
   - **Speech** — speaking rate, pitch variation, pause balance.
   - **Fused** — one combined score for that answer.
7. After the last question the session closes with an **overall score** and a one-line
   *guidance* sentence naming the user's weakest dimension.
8. The History page charts overall score over time and breaks each past session into its three
   dimensions, so the user can see whether they are improving.

**Design intent** (from `PRODUCT.md`): honest and constructive, never gamified. Every signal is
translated into something a person can act on, and the app is explicit about its own limits — if
the camera is blocked or transcription dies, the user can still type their answer and continue.

---

## 2. Words you need to know

| Term | Meaning in this codebase |
|---|---|
| **Session** | One complete mock interview. A MongoDB document holding every question, transcript and score. |
| **Response** | One question-and-answer turn inside a session (sub-document of Session). |
| **Stage** | The purpose of a question: `intro`, `experience`, `technical`, `behavioral`, `closing`. |
| **Stage plan** | The ordered list of stages for a session, fixed when the session starts. |
| **Follow-up** | A question that probes the previous answer instead of advancing the stage plan. Capped at 2 in a row. |
| **Fused score** | `0.5 × content + 0.25 × facial + 0.25 × speech`, rounded. |
| **Partial / final** | Speech-to-text output. *Partial* = provisional, overwritten as more audio arrives. *Final* = committed, appended to the transcript. |
| **Engine** | The speech-to-text provider in use: Deepgram (cloud, preferred) or faster-whisper (local, fallback). |
| **Transcription proxy** | Node code that relays browser audio to the engine so the engine's API key never reaches the browser. |
| **Guidance** | The one-sentence prep recommendation stored on a completed session. |
| **VAD** | Voice Activity Detection — tells speech apart from silence, used to decide when a transcript segment is complete. |

---

## 3. The four services

Four processes plus two external APIs. Nothing is shared between them except HTTP, WebSockets
and the database.

```mermaid
flowchart LR
  subgraph Browser["Browser — React 18 + Vite"]
    UI["Pages: Login, Signup, Dashboard,<br/>Interview, History"]
    MR["MediaRecorder<br/>camera + mic"]
    MP["MediaPipe FaceDetector<br/>loaded from CDN"]
  end

  subgraph Node["Backend — Node 20 / Express :5000"]
    API["REST API /api/*"]
    WSG["WebSocket gateway<br/>/ws/transcribe/:sessionId"]
    PROXY["transcriptionProxy.js<br/>engine selection"]
    LLM["llmService.js<br/>question + evaluation"]
  end

  subgraph Py["AI service — Python 3.11 / FastAPI :8000"]
    AN["POST /analyze<br/>facial + speech + NLP"]
    RES["POST /parse-resume"]
    TR["POST /transcribe"]
    WSW["WS /ws/transcribe<br/>ffmpeg + VAD + Whisper"]
  end

  DB[("MongoDB :27017<br/>mock_interviewer")]
  GEM{{"Google Gemini API"}}
  DG{{"Deepgram API"}}

  UI -->|"HTTPS JSON + multipart, Bearer JWT"| API
  MR -->|"WebM/Opus audio every 250 ms"| WSG
  WSG --> PROXY
  PROXY -->|"audio, if DEEPGRAM_API_KEY set"| DG
  PROXY -->|"audio, otherwise"| WSW
  API --> LLM --> GEM
  API -->|"multipart: video blob, question, transcript"| AN
  API --> RES
  API -->|"fallback re-transcribe"| TR
  API --> DB
```

**Why the audio goes through Node instead of straight to Deepgram:** the Deepgram key must stay
on the server. The browser only ever talks to our own backend, and the backend decides which
engine to use. Swapping engines needs no frontend change.

| Service | Tech | Port | Responsibility |
|---|---|---|---|
| `frontend` | React 18, Vite 5, Tailwind 3, React Router 6, Recharts 3 | 5173 | All UI, camera/mic capture, device readiness checks, charts |
| `backend` | Node 20, Express 4, Mongoose 8, ws 8, helmet, express-rate-limit, multer | 5000 | Auth, session orchestration, question generation, answer evaluation, score fusion, WebSocket gateway |
| `ai-services` | Python 3.11, FastAPI, sentence-transformers, VADER, librosa, OpenCV, MediaPipe, faster-whisper, webrtcvad, ffmpeg | 8000 | Resume parsing, facial/speech/semantic scoring, local speech-to-text |
| `mongo` | MongoDB 7 | 27017 | Users and sessions |

---

## 4. Repository map

```
multimodal-ai-interviewer/
├── docker-compose.yml          4 services + named volume mongo_data
├── README.md                   quick start
├── PRODUCT.md                  product positioning and principles
├── DESIGN.md                   design tokens: colours, type, spacing, components
├── REALTIME_TRANSCRIPTION_DESIGN.md   deep design note on the streaming pipeline
├── PROJECT_GUIDE.md            this document
│
├── backend/
│   ├── .env                    real secrets — gitignored, never commit
│   ├── .env.example            template; copy to .env
│   ├── Dockerfile
│   └── src/
│       ├── server.js           boot: env, helmet, CORS, rate limit, routes, HTTP+WS server
│       ├── ws.js               WebSocket upgrade handling and JWT check
│       ├── config/db.js        Mongoose connection (exits the process on failure)
│       ├── models/
│       │   ├── User.js         user + embedded parsed resume
│       │   └── Session.js      session + embedded responses
│       ├── routes/
│       │   ├── auth.routes.js
│       │   └── interview.routes.js
│       ├── middleware/
│       │   └── auth.middleware.js   requireAuth (HTTP) and verifyToken (WS)
│       ├── controllers/
│       │   ├── auth.controller.js      signup / login / me
│       │   └── interview.controller.js orchestration + score fusion + guidance
│       └── services/
│           ├── llmService.js           Gemini: generateQuestion, evaluateAnswer, fallback bank
│           ├── interviewPlan.js        stage descriptions and stage-plan builder
│           └── transcriptionProxy.js   Deepgram proxy and Whisper proxy
│
├── ai-services/
│   ├── Dockerfile              installs ffmpeg
│   ├── requirements.txt
│   ├── main.py                 /health /parse-resume /transcribe /analyze + scoring functions
│   └── routers/
│       └── transcribe_stream.py  POST /transcribe/stream and WS /ws/transcribe
│
└── frontend/
    ├── vite.config.js
    ├── tailwind.config.js
    └── src/
        ├── main.jsx            React root + BrowserRouter
        ├── App.jsx             nav bar, routes, Protected route guard
        ├── api.js              axios instance: token header + 401 auto-logout
        ├── index.css           design tokens and component classes
        ├── components/
        │   ├── AuthShell.jsx       shared login/signup frame
        │   ├── TranscriptPanel.jsx live transcript box with status chips
        │   └── icons.jsx           inline SVG icon set
        └── pages/
            ├── Login.jsx
            ├── Signup.jsx
            ├── Dashboard.jsx    interview setup form + resume upload + recent sessions
            ├── Interview.jsx    the big one: device check, recording, WebSocket, submit, results
            └── History.jsx      Recharts trend line + dimension bars + session list
```

**Rough sizes:** `Interview.jsx` ≈ 1020 lines, `interview.controller.js` ≈ 333, `main.py` ≈ 428,
`transcribe_stream.py` ≈ 416, `llmService.js` ≈ 244, `transcriptionProxy.js` ≈ 250.
`Interview.jsx` is where most of the complexity lives; read it last.

---

## 5. Data model

Two collections. Everything about one interview lives inside a single `sessions` document —
there is no separate `responses` collection.

```mermaid
erDiagram
  USER ||--o{ SESSION : "runs"
  USER ||--o| RESUME : "embeds"
  SESSION ||--o{ RESPONSE : "embeds"

  USER {
    ObjectId _id
    string name
    string email "unique"
    string passwordHash "bcrypt, 10 rounds"
    string domain "default General"
    string targetRole
    string experienceLevel "Fresher | 1-3 yrs | 3+ yrs"
    string jobDescription
    date createdAt
    date updatedAt
  }
  RESUME {
    array skills
    array projects "max 5"
    number yearsExperience
    string rawText "first 4000 chars"
    date updatedAt
  }
  SESSION {
    ObjectId _id
    ObjectId user "ref User"
    string domain "required"
    string targetRole
    string experienceLevel
    string jobDescription
    number maxQuestions "5 | 6 | 8"
    string status "in_progress | completed"
    number followUpCount "consecutive follow-ups"
    array stagePlan
    number stageIndex
    number overallScore "set on completion"
    string guidance "set on completion"
    date createdAt
    date updatedAt
  }
  RESPONSE {
    string question "required"
    string transcript
    number facialScore "0-100 or null"
    number speechScore "0-100 or null"
    number nlpScore "0-100 or null, content score"
    number fusedScore "0-100 or null"
    string feedback
  }
```

Three details worth knowing:

- **A question is written before it is answered.** `startSession` pushes
  `{ question, transcript: "" }` immediately. The *last* element of `responses` is always the
  question currently on screen. `submitResponse` fills it in, then pushes the next one.
- **`nlpScore` holds the content score,** which is normally the Gemini evaluation — not the
  Python semantic-similarity number. The field name predates that change.
- **No separate index declarations.** Only `email` is unique. History queries filter on
  `{ user, status }` and will want a compound index as data grows.

---

## 6. Journey 1 — Sign up and log in

```mermaid
sequenceDiagram
  participant B as Browser
  participant N as Node /api/auth
  participant M as MongoDB

  B->>N: POST /signup {name, email, password, domain}
  N->>M: findOne({email})
  M-->>N: null
  N->>N: bcrypt.hash(password, 10)
  N->>M: create user
  N->>N: jwt.sign({userId}, JWT_SECRET, 7d)
  N-->>B: 201 {token, user}
  B->>B: localStorage.setItem("token" / "user")
  B->>B: navigate("/")

  Note over B,N: every later call sends Authorization: Bearer token

  B->>N: GET /auth/me
  N->>N: requireAuth → verifyToken
  N->>M: findById(userId)
  N-->>B: 200 user (passwordHash stripped)
```

**Rules in force**

- Password hashing: bcryptjs, 10 salt rounds. The hash is never returned by any endpoint.
- Token: HS256 JWT carrying only `{ userId }`, valid 7 days. No refresh token, no revocation list.
- Storage: `localStorage`. Any 401 response triggers `api.js` to clear storage and redirect to
  `/login` (see `frontend/src/api.js:14`).
- Route protection on the client is cosmetic (`Protected` just checks a token exists). The real
  check is `requireAuth` on the server for every `/api/interview/*` and `/api/auth/me` route.
- Duplicate email returns **409**; wrong credentials return **401** with the same message for
  "user not found" and "bad password", so the endpoint does not leak which emails are registered.
- At boot, `server.js` **exits** if `NODE_ENV=production` and `JWT_SECRET` is missing or still
  the dev default. Outside production it warns and uses `dev_secret_change_me`.

---

## 7. Journey 2 — Resume upload and parsing

Triggered from the Dashboard when the user attaches a file before starting a session.

```mermaid
sequenceDiagram
  participant B as Browser
  participant N as Node
  participant P as Python /parse-resume
  participant M as MongoDB

  B->>N: POST /api/interview/resume (multipart "resume")
  N->>N: multer writes to ./uploads/
  N->>N: read file into a Blob
  N->>P: POST /parse-resume (multipart "file")
  P->>P: pypdf (.pdf) or python-docx (.docx) or utf-8 decode
  P->>P: extract_resume_info(text)
  P-->>N: {skills, projects, yearsExperience, rawText}
  N->>N: delete temp file (finally block)
  N->>M: user.resume = parsed
  N-->>B: 200 {message, resume}
```

**How `extract_resume_info` works** (`ai-services/main.py:139`) — deliberately simple, no ML:

- **Skills**: word-boundary regex against a fixed list of ~31 technologies (python, react, docker,
  pytorch, …). Matches are title-cased, or upper-cased when 3 characters or fewer.
- **Projects**: scans lines after a line containing "project(s)", stops at
  education/experience/work/skills/certifications, keeps lines 6–99 characters long with bullet
  characters stripped. Maximum 5.
- **Years of experience**: regex `(\d+)\+?\s*(year|yrs|yr)`, takes the largest value under 40.
- **rawText**: truncated to 4000 characters before it is stored.

If the Python service is unreachable, Node logs a warning and saves an **empty** resume rather
than failing the request. The parsed values only feed the question prompt, so a miss degrades
question personalisation and nothing else.

> **Privacy note:** resume text is stored in plain text on the user document, and uploads land on
> the backend's local disk before being forwarded. Both are flagged in
> [section 19](#19-known-gaps-and-the-roadmap).

---

## 8. Journey 3 — Starting an interview

`POST /api/interview/start` does five things: decide the length, build the stage plan, create the
session, remember the user's setup choices, and generate the first question.

**Length by experience level** (`interview.controller.js:59`):

| Experience level | `maxQuestions` |
|---|---|
| Fresher (default) | 5 |
| 1-3 yrs | 6 |
| 3+ yrs | 8 |

**Stage plans** (`services/interviewPlan.js`):

| Questions | Plan |
|---|---|
| ≤ 5 | intro, experience, technical, technical, behavioral |
| 6 | intro, experience, technical, technical, behavioral, closing |
| 7 | intro, experience, experience, technical, technical, behavioral, closing |
| 8 | intro, experience, experience, technical, technical, technical, behavioral, closing |

### How the interview advances

The interesting part is that the stage plan is a *budget*, not a script. After each answer the
LLM decides whether to probe deeper (`follow_up`, stage index stays put) or move on
(`new_topic`, stage index advances). The session always ends after `maxQuestions` questions, so
follow-ups consume budget that later stages would have used.

```mermaid
stateDiagram-v2
  [*] --> Intro: startSession builds stagePlan, stageIndex = 0
  Intro --> Decide: answer submitted
  Decide --> SameStage: type = follow_up, followUpCount += 1
  Decide --> NextStage: type = new_topic, followUpCount = 0, stageIndex += 1
  SameStage --> Decide: answer submitted
  NextStage --> Decide: answer submitted
  Decide --> Completed: responses.length == maxQuestions
  Completed --> [*]
  note right of SameStage
    followUpCount >= 2 forces the next
    prompt to demand a new topic
  end note
```

### Question generation

`llmService.generateQuestion(domain, history, followUpCount, candidateContext, stage)` builds a
prompt from four ingredients:

1. **Domain** — e.g. "Software Engineering".
2. **Candidate context** — target role, experience level, resume skills and projects, job description.
3. **Stage instruction** — the prose description of the current stage from `STAGE_DESCRIPTIONS`.
4. **History** — every previous question, the candidate's transcript, and its fused score.

It asks Gemini for strict JSON: `{"type": "follow_up" | "new_topic", "question": "..."}` using
`responseMimeType: application/json`, `temperature: 0.7`, `maxOutputTokens: 256`, and a **6 second
timeout**.

**Model ladder** (`llmService.js:8`) — tried in order, falling through only on failure:

```
gemini-3.8-flash  →  gemini-3.5-flash-lite  →  gemini-flash-latest  →  static question bank
```

The static bank (`fallbackQuestion`) covers Software Engineering, Data Science and General, with
questions grouped by stage. It is used when `GEMINI_API_KEY` is unset **or** every model call
fails, so the app is fully usable with no API key at all — it just stops adapting.

---

## 9. Journey 4 — The pre-interview device check

Before the first question, `Interview.jsx` runs a readiness gate. This exists because a grey
camera feed or a backlit face silently destroys the facial score, and users could not tell why.

```mermaid
flowchart TD
  A["User clicks Start check"] --> B["getUserMedia({audio, video})"]
  B -->|denied| X["Typing-only path: proceedWithoutCamera()"]
  B -->|granted| C["Bind stream to preview video"]
  C --> D["startMicLevelMeter: AudioContext + AnalyserNode → 0-100 bar"]
  C --> E["startFrameAnalysis: load MediaPipe FaceDetector from jsDelivr CDN"]
  E --> F["analyzeFrame() every 600 ms"]
  F --> G{"luminance range < 8?"}
  G -->|yes| G1["No video signal — covered lens or another app has the camera"]
  G -->|no| H{"exactly 1 face?"}
  H -->|none| H0["No person detected"]
  H -->|more than 1| H2["More than one person visible"]
  H -->|yes| I["Check size, centring, lighting, backlight"]
  I --> J{"any warning?"}
  J -->|yes| J1["Show the first warning over the preview"]
  J -->|no| K["ready = true → Continue enabled"]
  X --> L["Interview screen"]
  K --> L
```

**The thresholds** (`Interview.jsx`, `analyzeFrame`):

| Check | Pass condition | Message when it fails |
|---|---|---|
| Video signal | max−min luminance ≥ 8 | "No video signal — camera on but image blank" |
| Face count | exactly 1 | "No person detected" / "More than one person is visible" |
| Face size | 0.14 ≤ box width / frame width ≤ 0.60 | "You look far away" / "You're too close" |
| Horizontal centring | 0.30 ≤ centre x ≤ 0.70 | "Center yourself horizontally" |
| Vertical centring | 0.25 ≤ centre y ≤ 0.75 | "Adjust the camera so your face is centered vertically" |
| Overall brightness | 55 ≤ mean luminance ≤ 215 | "Too dark" / "Overexposed" |
| Backlight | scene mean − face mean ≤ 45 | "You appear backlit" |

The detector loads from a CDN (`@mediapipe/tasks-vision@0.10.8`, `blaze_face_short_range.tflite`),
GPU delegate first then CPU. If the load fails the app drops to **lighting-only** mode rather
than blocking the user. `Re-test` tears down the stream, closes the AudioContext, waits 300 ms and
starts over — needed because another app holding the camera only releases it after the tracks stop.

---

## 10. Journey 5 — Live speech-to-text

This is the most intricate part of the system. The browser never talks to a speech vendor; it
streams audio to our own backend, which relays it to whichever engine is configured.

```mermaid
flowchart TB
  subgraph Browser
    S["MediaStream (camera + mic)"]
    VR["MediaRecorder #1 — video+audio, timeslice 1000 ms → Blob for scoring"]
    AR["MediaRecorder #2 — audio only, audio/webm;codecs=opus, timeslice 250 ms"]
    HDR["headerChunkRef: first chunk = WebM init segment"]
    WS["WebSocket /ws/transcribe/:sessionId?token=JWT"]
  end

  subgraph Node["Node gateway"]
    UP["ws.js: verify JWT on upgrade, close 4001 if invalid"]
    PX["transcriptionProxy.js"]
    CLEAN["collapseRepeats + dedupe finals + drop confidence below 0.3"]
  end

  subgraph Deepgram["Deepgram — primary, if key set"]
    DGW["nova-3, interim_results, endpointing 300 ms, utterance_end_ms 1000, KeepAlive every 8 s"]
  end

  subgraph Whisper["Local Whisper — fallback"]
    FF["ffmpeg: WebM/Opus → 16 kHz mono s16le PCM"]
    VAD["webrtcvad level 2, 30 ms / 960-byte frames"]
    SEG["commit on 300 ms silence or 4.5 s continuous speech"]
    WM["faster-whisper base.en int8: beam 5 final, beam 1 partial every 1.2 s"]
  end

  S --> VR
  S --> AR
  AR --> HDR
  AR -->|"binary frames"| WS --> UP --> PX
  PX -->|"audio"| DGW
  PX -->|"audio"| FF --> VAD --> SEG --> WM
  DGW -->|"JSON results"| CLEAN
  WM -->|"isFinal frames"| CLEAN
  CLEAN -->|"final appended, partial overwritten"| WS
```

### Why two recorders

One `MediaRecorder` captures **video + audio at a 1000 ms timeslice** and produces the blob that
gets uploaded for facial and prosody scoring. A second captures **audio only at 250 ms** and that
is what goes over the socket. Sending VP8 video into a speech API was the original bug: audio-only
Opus is roughly 2–3 KB per 250 ms instead of hundreds of KB, and both engines decode it directly.

### Why the header chunk is kept

A WebM stream starts with an initialisation segment. Mid-stream chunks are undecodable without it.
If the socket drops and reconnects, the upstream decoder is brand new, so the client **replays
`headerChunkRef`** as the first frame after reconnect. The Whisper path also accepts a
`{"type":"reset"}` control frame that restarts its ffmpeg process for the same reason.

### Reconnect behaviour

On an abnormal close while still recording, the client retries up to **3 times, 1.5 s apart**.
After that it sets `transcriptFallback`, shows "you can type your answer manually", and the
transcript box becomes an editable textarea. The same fallback fires on any `{error: ...}` frame
from the server, so a bad Deepgram key surfaces as a visible message instead of an empty box.

### Noise suppression

Both engines hallucinate on silence ("okay okay okay"). Three filters run in
`transcriptionProxy.js` for both paths:

- `collapseRepeats` — drops consecutive duplicate words, case-insensitively.
- final-segment dedupe — ignores a committed segment identical to the previous one.
- Deepgram only: discard finals with confidence below **0.3**.

Whisper adds decoder-level guards: `condition_on_previous_text=false` (prevents repetition loops),
`no_speech_threshold=0.6`, `log_prob_threshold=-1.0`, `temperature=0.0`.

### Engine comparison

| | Deepgram `nova-3` | faster-whisper `base.en` |
|---|---|---|
| Selected when | `DEEPGRAM_API_KEY` is set | key is empty |
| Cost | paid, per minute | free, local |
| Ingests WebM/Opus | yes, directly | no — needs ffmpeg |
| Interim results | native | synthesised every 1.2 s with greedy decoding |
| Hardware | none | CPU-heavy; `WHISPER_DEVICE=cuda` for GPU |
| Tuning knobs | `DEEPGRAM_MODEL` | `WHISPER_MODEL`, `WHISPER_DEVICE`, `WHISPER_COMPUTE_TYPE` |

---

## 11. Journey 6 — Submitting an answer and scoring it

`POST /api/interview/:sessionId/respond` is the heart of the backend. One call does transcript
resolution, three-channel analysis, LLM evaluation, fusion, persistence, and next-question
generation.

```mermaid
sequenceDiagram
  participant B as Browser
  participant N as Node
  participant P as Python :8000
  participant G as Gemini
  participant M as MongoDB

  B->>N: POST /:sessionId/respond — multipart video blob + transcript text
  N->>M: findOne({_id, user}) — 404 if missing, 409 if completed
  N->>N: read uploaded media from disk

  alt live transcript is empty
    N->>P: POST /transcribe (whole recording, 120 s timeout)
    P-->>N: {transcript}
  end

  N->>P: POST /analyze {question, transcript, file}
  P->>P: score_nlp — MiniLM cosine + VADER + depth
  P->>P: score_facial — OpenCV frames + MediaPipe Face Mesh
  P->>P: score_speech — librosa WPM, pitch, pauses
  P-->>N: {facialScore, speechScore, nlpScore, feedback}

  N->>G: evaluateAnswer(question, transcript, context, domain)
  G-->>N: {score, strengths, improvement}
  Note over N: contentScore = Gemini score, or the Python nlpScore if Gemini is unavailable

  N->>N: fusedScore = round(0.5 content + 0.25 facial + 0.25 speech)
  N->>N: append delivery hints when facial or speech below 60
  N->>N: delete temp upload

  alt more questions remain
    N->>G: generateQuestion(...)
    N->>M: push next question, update stageIndex / followUpCount
    N-->>B: {done: false, nextQuestion, lastScore}
  else last question answered
    N->>M: status=completed, overallScore=mean(fusedScore), guidance=buildGuidance()
    N-->>B: {done: true, overallScore, guidance}
  end
```

### Score fusion

```
fusedScore = round( 0.50 × contentScore      ← Gemini evaluation (or MiniLM similarity)
                  + 0.25 × facialScore        ← MediaPipe Face Mesh over the video
                  + 0.25 × speechScore )      ← librosa prosody over the audio
```

Content is weighted half because it is what an interviewer actually decides on; delivery is the
other half, split evenly between what the camera sees and what the microphone hears.

### Feedback assembly

`current.feedback` is a concatenation of:

1. The Gemini `strengths` + `improvement` sentences, or the Python NLP feedback line if Gemini
   was unavailable.
2. `"Work on steadier eye contact and a more relaxed expression."` when `facialScore < 60`.
3. `"Slow down slightly and cut filler words for clearer delivery."` when `speechScore < 60`.

### The transcript decision

The live WebSocket transcript is the **primary** source. The expensive whole-file re-transcription
only runs when the client sent no usable text — a deliberate change, because re-running Whisper on
every answer added tens of seconds per turn for no gain.

---

## 12. Journey 7 — Finishing and reviewing history

**On completion** (`interview.controller.js:256`):

- `status` becomes `completed`.
- `overallScore` = mean of all non-null `fusedScore` values, rounded.
- `guidance` = `buildGuidance(session)`: averages facial, speech and content across the session,
  sorts the three, and names the lowest — *"Your weakest area this session was vocal tone and
  fluency (avg score 58/100). Focus your next practice sessions there."*

**History page.** `GET /api/interview/history` returns only completed sessions, newest first, each
with per-dimension averages and the full response list. The UI renders:

- a **line chart** of `overallScore` over time (Recharts `LineChart`);
- a **grouped bar chart** per session labelled **Presence** (facial), **Delivery** (speech) and
  **Relevance** (content) — the UI uses friendlier names than the database fields;
- a list of past sessions with their guidance text, question count and domain.

The Dashboard reuses the same endpoint to show recent sessions beside the setup form.

---

## 13. The scoring rules in full

Everything here lives in `ai-services/main.py`. All three functions clamp their result and return
a neutral default rather than raising, so a single broken channel never fails a submission.

### Content / NLP — `score_nlp`

```
relevance        = cosine_similarity( MiniLM(question), MiniLM(transcript) )   # about −1 … 1
relevance_score  = clamp( (relevance + 0.2) / 0.8 × 100, 0, 100 )
tone_adjustment  = VADER_compound × 10                                         # −10 … +10
depth_bonus      = min(10, word_count / 80 × 10)                               # 0 … +10
penalty          = 0 (Fresher) | 8 (1-3 yrs) | 15 (3+ yrs)
final            = clamp( relevance_score + tone_adjustment + depth_bonus − penalty, 0, 100 )
```

Empty transcript returns **0** with "No answer was recorded". Feedback bands: ≥75 strong, ≥50
decent, below that "tie your answer more directly back to the question".

Model: `sentence-transformers/all-MiniLM-L6-v2`, lazily loaded on first use and cached in a module
global. Same for the VADER analyser.

### Facial — `score_facial`

Samples **one frame per second** of the uploaded video with OpenCV, runs MediaPipe **Face Mesh**
(`refine_landmarks=True`, one face) on each, and uses landmark 1 (nose tip):

```
eye_contact_ratio = frames where 0.35 ≤ nose.x ≤ 0.65 and 0.30 ≤ nose.y ≤ 0.70
                    ÷ frames where a face was found
visibility_ratio  = frames with a face ÷ frames sampled
stability_score   = max(0, 1 − min(1, (var(nose.x) + var(nose.y)) × 50))

score = clamp( (0.5 × eye_contact_ratio + 0.3 × visibility_ratio + 0.2 × stability_score) × 100,
               30, 100 )
```

Returns **65** when there is no media, the video cannot be opened, no frames were sampled, or
anything throws. Note the floor of 30 — the facial channel never reports below that.

### Speech — `score_speech`

```
score = 0.40 × wpm_score + 0.35 × pitch_score + 0.25 × pause_score   (clamped 30 … 100)
```

| Sub-score | Measurement | Bands |
|---|---|---|
| `wpm_score` | words in transcript ÷ audio duration × 60 | 120–170 → **95**; 90–120 or 170–200 → **80**; 60–90 or 200–240 → **65**; else **50** |
| `pitch_score` | std-dev of `librosa.piptrack` pitches between 60–400 Hz, above median magnitude | 15–60 Hz → **90**; 8–15 or 60–80 → **75**; else **60**; **70** if fewer than 10 valid pitches |
| `pause_score` | silence ratio from `librosa.effects.split(top_db=30)` | 0.08–0.30 → **90**; 0.02–0.08 or 0.30–0.45 → **75**; else **60** |

Audio shorter than 0.5 s, or any exception, returns **65**.

### Default and placeholder values — a quick reference

| Situation | Score used |
|---|---|
| No media uploaded (typing-only answer) | facial 65, speech 65 |
| Python `/analyze` call fails or times out | facial 60, speech 60, content 60 (set in Node) |
| Gemini evaluation unavailable | content = Python `nlpScore` |
| Empty transcript | content 0 |
| Facial or speech analysis throws | 65 for that channel |

Because a typing-only answer still scores 65 on two channels it cannot hit a very low fused score,
which is a known fairness issue — see [section 19](#19-known-gaps-and-the-roadmap).

---

## 14. HTTP API reference

Base URL `http://localhost:5000`. All `/api/*` routes are rate limited to **300 requests per IP
per 15 minutes**. JSON bodies are capped at **1 MB**. CORS allows only the origins in
`CORS_ORIGIN` (comma-separated; defaults to `http://localhost:5173`).

| Method | Path | Auth | Body | Returns |
|---|---|---|---|---|
| GET | `/health` | — | — | `{status:"ok"}` |
| POST | `/api/auth/signup` | — | `{name, email, password, domain?}` | `201 {token, user}` · `400` missing field · `409` email taken |
| POST | `/api/auth/login` | — | `{email, password}` | `200 {token, user}` · `401` bad credentials |
| GET | `/api/auth/me` | Bearer | — | `200` user without `passwordHash` · `404` |
| POST | `/api/interview/resume` | Bearer | multipart `resume` | `200 {message, resume}` · `400` no file |
| POST | `/api/interview/start` | Bearer | `{domain, targetRole, experienceLevel, jobDescription}` | `201 {sessionId, question, maxQuestions}` |
| POST | `/api/interview/:sessionId/respond` | Bearer | multipart `video` and/or `audio` + field `transcript` | `200 {done:false, nextQuestion, lastScore}` or `{done:true, overallScore, guidance}` · `404` · `409` already completed |
| GET | `/api/interview/:sessionId` | Bearer | — | `200` full session document · `404` |
| GET | `/api/interview/history` | Bearer | — | `200 {history:[...]}` completed sessions newest first |

Every session lookup filters on `{ _id, user: req.userId }`, so one user can never read or write
another user's session.

Uploads go through **multer** to a local `uploads/` directory and are deleted in a `finally` block
after being forwarded. Route order matters in `interview.routes.js`: `/history` is declared before
`/:sessionId` so that "history" is not treated as a session id.

---

## 15. WebSocket protocol

### Browser → Node

```
ws://localhost:5000/ws/transcribe/<sessionId>?token=<JWT>
```

The upgrade handler (`ws.js`) destroys any socket whose path does not start with
`/ws/transcribe`, and closes with code **4001 "Unauthorized"** when the token fails to verify.
The token travels in the query string because browsers cannot set headers on a WebSocket
handshake — see [section 19](#19-known-gaps-and-the-roadmap) for why that matters.

| Direction | Frame | Meaning |
|---|---|---|
| → server | binary | WebM/Opus audio chunk (about 250 ms) |
| ← client | `{"isFinal": false, "partial": "..."}` | Provisional text; replaces the current partial |
| ← client | `{"isFinal": true, "final": "..."}` | Committed text; appended to the transcript |
| ← client | `{"error": "transcription_unavailable", "detail": "..."}` | Engine failed; client switches to typing mode |

### Node → Python (fallback engine only)

```
ws://ai-services:8000/ws/transcribe        header  X-Session-Id: <sessionId>
```

| Direction | Frame | Meaning |
|---|---|---|
| → Python | binary | audio chunk, piped to ffmpeg stdin |
| → Python | `{"type":"reset"}` | restart the ffmpeg decoder (after a reconnect) |
| → Python | `{"type":"end"}` | flush and close |
| ← Node | `{"isFinal": …, "final" or "partial": …}` | same schema as above |

### Node → Deepgram (primary engine)

`wss://api.deepgram.com/v1/listen` with `Authorization: Token <key>` and query parameters
`model=nova-3`, `language=en`, `smart_format=true`, `punctuate=true`, `interim_results=true`,
`endpointing=300`, `utterance_end_ms=1000`, `vad_events=true`. A `{"type":"KeepAlive"}` message
every 8 s prevents Deepgram from closing the idle socket; `{"type":"CloseStream"}` ends it.

Both proxies buffer up to **512 chunks** while the upstream socket is still opening, then flush
them in order.

---

## 16. Configuration and secrets

`backend/.env` — copy from `backend/.env.example`. It is gitignored; never commit it.

| Variable | Default | Notes |
|---|---|---|
| `PORT` | 5000 | Express/WS port |
| `NODE_ENV` | development | `production` makes the `JWT_SECRET` check fatal |
| `MONGO_URI` | `mongodb://localhost:27017/mock_interviewer` | compose overrides to `mongodb://mongo:27017/...` |
| `JWT_SECRET` | dev default | **required in production**; use `openssl rand -hex 32` |
| `CORS_ORIGIN` | `http://localhost:5173` | comma-separated list of allowed origins |
| `GEMINI_API_KEY` | — | free key from Google AI Studio; without it the static question bank is used |
| `AI_SERVICE_URL` | `http://localhost:8000` | compose overrides to `http://ai-services:8000` |
| `DEEPGRAM_API_KEY` | — | set → Deepgram; empty → local Whisper |
| `DEEPGRAM_MODEL` | `nova-3` | |

Python service (environment variables, no `.env` file):

| Variable | Default | Notes |
|---|---|---|
| `WHISPER_MODEL` | `base.en` | `small.en` on a stronger machine |
| `WHISPER_DEVICE` | `cpu` | `cuda` for GPU |
| `WHISPER_COMPUTE_TYPE` | `int8` | `float16` on GPU |

Frontend: `VITE_API_URL` (default `http://localhost:5000/api`). The WebSocket URL is derived from
it by swapping `http` for `ws` and stripping the trailing `/api`.

---

## 17. Running the stack

### Docker Compose — one command

```bash
cp backend/.env.example backend/.env    # fill in secrets
docker compose up --build
```

Frontend http://localhost:5173 · API http://localhost:5000 · AI service http://localhost:8000 ·
Mongo on 27017 with data in the `mongo_data` volume. Backend and frontend mount their source for
hot reload; the AI service runs 4 uvicorn workers.

### Local development — three terminals

```bash
# 1 — backend
cd backend && cp .env.example .env && npm install && npm run dev

# 2 — AI service  (needs ffmpeg on PATH)
cd ai-services && python -m venv .venv && .\.venv\Scripts\activate
pip install -r requirements.txt && uvicorn main:app --reload --port 8000

# 3 — frontend
cd frontend && npm install && npm run dev
```

**First-run expectations.** The Python service downloads models lazily: MiniLM on the first
`/analyze`, Whisper on the first transcription. The first request after boot is therefore slow;
later ones are not. MongoDB must be reachable or the backend exits immediately
(`config/db.js` calls `process.exit(1)`).

**Minimum to get a working demo:** Mongo + backend + frontend. The app runs with no Gemini key
(static questions), no Deepgram key (local Whisper), and no camera (typing mode) — each missing
piece degrades one feature instead of breaking the app.

---

## 18. What happens when things break

Every external dependency has a defined fallback. This is the single most important design
property of the system, and it is worth knowing by heart.

```mermaid
flowchart TD
  subgraph Q["Question generation"]
    Q1["gemini-3.8-flash"] -->|fails| Q2["gemini-3.5-flash-lite"]
    Q2 -->|fails| Q3["gemini-flash-latest"]
    Q3 -->|fails or no key| Q4["Static question bank per domain and stage"]
  end

  subgraph C["Content scoring"]
    C1["Gemini evaluateAnswer"] -->|fails or no key| C2["MiniLM cosine similarity from /analyze"]
    C2 -->|Python unreachable| C3["Placeholder 60"]
  end

  subgraph T["Transcription"]
    T1["Deepgram nova-3"] -->|no key| T2["Local faster-whisper"]
    T1 -->|socket error| T4
    T2 -->|unavailable| T4["Editable textarea — user types the answer"]
    T3["3 reconnects, 1.5 s apart"] --> T4
  end

  subgraph D["Delivery scoring"]
    D1["MediaPipe Face Mesh + librosa"] -->|no media or error| D2["Neutral 65"]
    D1 -->|analyze unreachable| D3["Placeholder 60"]
  end

  subgraph R["Resume parsing"]
    R1["pypdf / python-docx"] -->|service down| R2["Empty resume saved, questions less personalised"]
  end
```

**Failures that are not handled gracefully:**

| Failure | Current behaviour |
|---|---|
| MongoDB unreachable at boot | backend process exits with code 1 |
| MongoDB drops mid-session | request returns 500; the answer is lost |
| Submit request fails | error shown, blob and transcript kept in memory so the user can retry without re-recording |
| JWT expires during a long session | 401 → `api.js` clears storage and redirects to `/login`; in-progress answer is lost |
| CDN blocked (MediaPipe) | device check falls back to lighting-only, interview proceeds |

---

## 19. Known gaps and the roadmap

### Done

- **Phase 0** — corrected Gemini model ids; moved Whisper off the event loop with
  `run_in_executor`; added helmet, scoped CORS, rate limiting and the boot-time JWT check.
- **Phase 1** — replaced chunked HTTP POST transcription with a persistent WebSocket; WebM header
  replay on reconnect; throttled interim transcripts; deterministic submit; visible submit errors.
- **Phase 2** — `evaluateAnswer()` became the primary content score with the semantic score as
  fallback; whole-file re-transcription is now conditional.
- **Engine decision** — Deepgram `nova-3` is the chosen primary STT, proxied through Node so the
  key stays server-side. `faster-whisper base.en` is the free offline fallback.

### Phase 3 — deployment hardening (open)

- Multi-stage Dockerfiles. Both Node images currently run `npm run dev` (nodemon) as their
  container command, which is a development server, and neither uses a lockfile-based `npm ci`.
- nginx with TLS so the WebSocket becomes `wss://`. **The JWT is currently in the WebSocket query
  string over plain `ws://`** — fine locally, not acceptable in production.
- Uvicorn worker sizing plus model warm-up at startup, so the first user does not pay the
  model-load cost. Note that 4 workers each load their own copy of MiniLM and Whisper.
- Object storage for uploads instead of the backend's local `uploads/` directory, and an upgrade
  to multer 2.x.

### Phase 4 — operability (open)

- Structured logging (today: `console.log` / `print`), request tracing, a `/metrics` endpoint.
- **There are no automated tests anywhere in the repository.** No unit tests for the scoring
  functions, no integration test for the submit flow. This is the largest single risk: the scoring
  formulas are pure functions and are the easiest, highest-value place to start.

### Other things worth fixing

| Area | Issue |
|---|---|
| Fairness | A typing-only answer still receives facial 65 and speech 65, so delivery scores are earned by not using a camera. Consider scoring content only when no media is present. |
| `stageIndex` | `Math.min(stageIndex + 1, stagePlan.length - 1)` means the final stage repeats if follow-ups consumed the budget earlier; the last question may not be the `closing` stage. |
| Naming | `Session.responses[].nlpScore` now stores the Gemini content score, not the NLP similarity score. Rename to `contentScore` with a migration. |
| Privacy | Resume `rawText` (4000 chars) and full transcripts are stored indefinitely in plain text, with no delete-my-data path. |
| Indexes | Only `email` is unique. History queries want a compound index on `{ user, status, createdAt }`. |
| Auth | 7-day JWT in `localStorage`, no refresh or revocation. A leaked token is valid for a week. |
| Session resume | Reopening an in-progress session restores the question but not the recording state, and an abandoned session stays `in_progress` forever. |
| Rate limiting | The LLM-calling endpoints share the global 300/15 min budget; Gemini quota is not protected separately. |

---

## 20. Where to start as a new contributor

**Read in this order.** Each file is understandable on its own if you take them in sequence:

1. `backend/src/models/Session.js` — the shape of all the data, 33 lines.
2. `backend/src/services/interviewPlan.js` — how an interview is structured, 16 lines.
3. `backend/src/controllers/interview.controller.js` — the orchestration, and the only place
   scores are fused.
4. `ai-services/main.py` — the three scoring functions. Pure, testable, self-contained.
5. `backend/src/services/transcriptionProxy.js` — the two engines side by side.
6. `frontend/src/pages/Interview.jsx` — the hardest file; read it after the others.

**Good first tasks, in increasing size:**

- Add pytest unit tests for `score_nlp`, `score_speech` and `score_facial` with fixture inputs.
  No test infrastructure exists yet, so this also establishes the pattern.
- Add the compound index on `sessions` and confirm the history query uses it.
- Swap the Node Dockerfiles to multi-stage builds running `npm ci` and `npm start`.
- Fix the typing-only fairness issue in `submitResponse`: when no media was uploaded, score
  content only and say so in the UI.
- Rename `nlpScore` to `contentScore` end to end, with a migration script.

**Conventions to follow**

- Backend is ES modules (`"type": "module"`), `async/await`, no TypeScript.
- Every external call is wrapped in `try/catch` with a `console.warn` and a usable fallback —
  keep that habit; it is why the app survives a missing API key.
- Frontend styling goes through the tokens and component classes in `DESIGN.md` and
  `frontend/src/index.css` (`surface`, `btn`, `chip`, `status`, `headline`) rather than ad-hoc
  Tailwind colour values.
- User-facing copy says what went wrong and what to do next. See `TranscriptPanel.jsx` for the
  tone to match.

---

*Each journey section above names the exact files and line numbers involved, so you can go
straight to the code.*
