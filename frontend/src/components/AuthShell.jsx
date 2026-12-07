import { IconTarget, IconWaveform, IconEye } from "./icons.jsx";

const CAPABILITIES = [
  { icon: IconTarget, label: "Answer relevance", note: "how closely you address the question" },
  { icon: IconWaveform, label: "Speech delivery", note: "pace, pitch variation, pauses" },
  { icon: IconEye, label: "Presence", note: "eye contact and steady framing" },
];

export default function AuthShell({ children }) {
  return (
    <div className="auth-split">
      <aside className="auth-aside flex flex-col justify-between px-10 lg:px-14 py-14">
        <div className="max-w-lg">
          <h1 className="headline text-[clamp(2.6rem,4.6vw,4rem)]" style={{ color: "#f4f8f6" }}>
            Rehearse the real interview, <em style={{ color: "#f0a08f" }}>out loud.</em>
          </h1>
          <p className="mt-6 text-[1.02rem] leading-relaxed" style={{ color: "#aebfbb", maxWidth: "40ch" }}>
            InterviewCoach runs adaptive mock interviews and scores both what you
            say and how you deliver it — so the answer you give tomorrow is the one
            you practiced today.
          </p>
        </div>

        <div className="mt-14 space-y-4">
          <p className="text-[0.88rem] font-medium" style={{ color: "#8ea09b" }}>
            Every answer is scored on three signals.
          </p>
          <ul className="space-y-3.5">
            {CAPABILITIES.map(({ icon: Icon, label, note }) => (
              <li key={label} className="flex items-start gap-3.5">
                <span
                  className="mt-0.5 grid place-items-center w-9 h-9 rounded-[10px] shrink-0"
                  style={{ background: "rgba(229,102,77,0.16)", color: "#f0a08f" }}
                >
                  <Icon size={18} />
                </span>
                <span>
                  <span className="block text-[0.95rem] font-semibold" style={{ color: "#eaf1ef" }}>
                    {label}
                  </span>
                  <span className="block text-[0.82rem]" style={{ color: "#8ea09b" }}>
                    {note}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      </aside>

      <main className="auth-main">
        <div className="w-full" style={{ maxWidth: "400px" }}>
          {children}
        </div>
      </main>
    </div>
  );
}
