import { useState, useEffect } from "react";
import { useNavigate, Link } from "react-router-dom";
import api from "../api.js";
import {
  IconArrowRight,
  IconArrowUpRight,
  IconDocument,
  IconUpload,
  IconCheck,
} from "../components/icons.jsx";

export default function Dashboard() {
  const [domain, setDomain] = useState("Software Engineering");
  const [targetRole, setTargetRole] = useState("");
  const [experienceLevel, setExperienceLevel] = useState("Fresher");
  const [jobDescription, setJobDescription] = useState("");
  const [resumeFile, setResumeFile] = useState(null);
  const [uploadStatus, setUploadStatus] = useState("");
  const [loading, setLoading] = useState(false);
  const [profile, setProfile] = useState(null);
  const [recentSessions, setRecentSessions] = useState([]);
  const navigate = useNavigate();

  // Load profile on mount from localStorage first (instant), then refresh from server
  useEffect(() => {
    const stored = localStorage.getItem("user");
    if (stored) {
      try {
        const u = JSON.parse(stored);
        setProfile(u);
        if (u.domain) setDomain(u.domain);
        if (u.targetRole) setTargetRole(u.targetRole);
        if (u.experienceLevel) setExperienceLevel(u.experienceLevel);
      } catch {}
    }
    // Fetch full profile + recent sessions from server
    fetchProfile();
    fetchRecentSessions();
  }, []);

  async function fetchProfile() {
    try {
      const { data } = await api.get("/auth/me");
      setProfile(data);
      localStorage.setItem("user", JSON.stringify(data));
      if (data.domain) setDomain(data.domain);
      if (data.targetRole) setTargetRole(data.targetRole);
      if (data.experienceLevel) setExperienceLevel(data.experienceLevel);
    } catch (err) {
      console.warn("[Dashboard] Failed to fetch profile:", err.message);
    }
  }

  async function fetchRecentSessions() {
    try {
      const { data } = await api.get("/interview/history");
      setRecentSessions((data.history || []).slice(0, 3));
    } catch {}
  }

  async function startInterview(e) {
    e.preventDefault();
    setLoading(true);
    setUploadStatus("");
    try {
      if (resumeFile) {
        setUploadStatus("Uploading & parsing resume…");
        const formData = new FormData();
        formData.append("resume", resumeFile);
        await api.post("/interview/resume", formData, {
          headers: { "Content-Type": "multipart/form-data" },
        });
      }

      setUploadStatus("Generating your first question with AI…");
      const { data } = await api.post("/interview/start", {
        domain,
        targetRole,
        experienceLevel,
        jobDescription,
      });

      navigate(`/interview/${data.sessionId}`, {
        state: { firstQuestion: data.question, maxQuestions: data.maxQuestions },
      });
    } catch (err) {
      console.error(err);
      setUploadStatus("Failed to start session. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  const scoreColor = (s) => (s >= 75 ? "text-teal" : s >= 50 ? "text-saffron-ink" : "text-danger");

  const DIMENSIONS = [
    { key: "facial", label: "Presence", bg: "bg-blue-soft", fg: "text-blue-ink" },
    { key: "speech", label: "Delivery", bg: "bg-teal-soft", fg: "text-teal-ink" },
    { key: "nlp", label: "Relevance", bg: "bg-saffron-soft", fg: "text-saffron-ink" },
  ];

  return (
    <div className="dashboard-page max-w-6xl mx-auto px-5 sm:px-8 py-10 space-y-9">
      {/* Welcome band */}
      {profile && (
        <section className="dashboard-welcome rounded-card p-7 sm:p-9 text-white" style={{ background: "var(--ink)" }}>
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
            <div className="max-w-xl">
              <p className="text-[0.82rem] font-semibold tracking-[0.02em]" style={{ color: "#9fb0ab" }}>
                {profile.targetRole
                  ? `Preparing for ${profile.targetRole} · ${profile.experienceLevel || "Fresher"}`
                  : "Let's set up your first session"}
              </p>
              <h1 className="headline text-[clamp(2rem,3.6vw,2.9rem)] mt-2" style={{ color: "#f4f8f6" }}>
                Welcome back, {profile.name?.split(" ")[0] || "there"}.
              </h1>
              {profile.resume?.skills?.length > 0 && (
                <div className="flex flex-wrap gap-1.5 mt-4">
                  {profile.resume.skills.slice(0, 6).map((skill) => (
                    <span key={skill} className="chip" style={{ background: "rgba(255,255,255,0.1)", color: "#dce7e3" }}>
                      {skill}
                    </span>
                  ))}
                  {profile.resume.skills.length > 6 && (
                    <span className="text-xs self-center" style={{ color: "#9fb0ab" }}>
                      +{profile.resume.skills.length - 6} more
                    </span>
                  )}
                </div>
              )}
            </div>
            {recentSessions.length > 0 && (
              <div className="shrink-0 md:text-right">
                <p className="font-display text-[3.4rem] leading-none font-semibold" style={{ color: "#f4f8f6", letterSpacing: "-0.04em" }}>
                  {recentSessions[0].overallScore}
                  <span className="text-[1.3rem]" style={{ color: "#7f938e" }}>/100</span>
                </p>
                <p className="text-xs mt-1" style={{ color: "#9fb0ab" }}>Last session score</p>
              </div>
            )}
          </div>
        </section>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-7">
        {/* Setup form */}
        <div className="lg:col-span-3 surface p-7 sm:p-8 space-y-6">
          <div>
            <h2 className="headline text-[1.6rem]">Set up a practice session</h2>
            <p className="text-muted text-[0.92rem] mt-1.5 measure">
              Questions are generated live from your role and background, then adapt to each answer you give.
            </p>
          </div>

          <form onSubmit={startInterview} className="space-y-5">
            <div>
              <label className="field-label">Target role <span className="text-coral">*</span></label>
              <input
                type="text"
                className="field text-[0.95rem]"
                placeholder="e.g. Backend Engineer, Data Scientist"
                value={targetRole}
                onChange={(e) => setTargetRole(e.target.value)}
                required
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="field-label">Domain</label>
                <select className="field text-[0.95rem]" value={domain} onChange={(e) => setDomain(e.target.value)}>
                  <option>Software Engineering</option>
                  <option>Data Science</option>
                  <option>General</option>
                </select>
              </div>
              <div>
                <label className="field-label">Experience</label>
                <select className="field text-[0.95rem]" value={experienceLevel} onChange={(e) => setExperienceLevel(e.target.value)}>
                  <option value="Fresher">Fresher · 5 questions</option>
                  <option value="1-3 yrs">1–3 yrs · 6 questions</option>
                  <option value="3+ yrs">3+ yrs · 8 questions</option>
                </select>
              </div>
            </div>

            <div>
              <label className="field-label">Resume <span className="text-muted font-normal">(PDF or DOCX, optional)</span></label>
              <label className="flex items-center gap-3 field cursor-pointer hover:border-line-strong">
                <span className="grid place-items-center w-9 h-9 rounded-[9px] bg-wash text-ink-soft shrink-0">
                  <IconUpload size={18} />
                </span>
                <span className="text-sm text-ink-soft truncate">
                  {resumeFile ? resumeFile.name : "Choose a file to tailor your questions"}
                </span>
                <input
                  type="file"
                  accept=".pdf,.docx,.doc"
                  className="sr-only"
                  onChange={(e) => setResumeFile(e.target.files[0])}
                />
              </label>
              {profile?.resume?.updatedAt && !resumeFile && (
                <p className="text-xs text-teal-ink mt-1.5 flex items-center gap-1.5">
                  <IconCheck size={14} /> Resume on file ({profile.resume.skills?.length || 0} skills detected) — leave blank to reuse
                </p>
              )}
            </div>

            <div>
              <label className="field-label">
                Job description <span className="text-muted font-normal">(optional — sharpens question targeting)</span>
              </label>
              <textarea
                className="field text-[0.95rem] h-24 resize-none leading-relaxed"
                placeholder="Paste the target job description to match key requirements…"
                value={jobDescription}
                onChange={(e) => setJobDescription(e.target.value)}
              />
            </div>

            {uploadStatus && (
              <p className="status status-warn working-pulse text-sm px-3.5 py-2.5">{uploadStatus}</p>
            )}

            <button type="submit" disabled={loading} className="btn btn-primary w-full py-3.5 text-[0.95rem]">
              {loading ? "Preparing your interview…" : "Start mock interview"}
              {!loading && <IconArrowRight size={18} />}
            </button>
          </form>
        </div>

        {/* Sidebar: recent sessions */}
        <div className="lg:col-span-2 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="headline text-[1.25rem]">Recent sessions</h2>
            <Link to="/history" className="link-coral text-sm inline-flex items-center gap-1">
              View all <IconArrowRight size={15} />
            </Link>
          </div>

          {recentSessions.length === 0 ? (
            <div className="surface-quiet p-7 text-center" style={{ borderStyle: "dashed" }}>
              <p className="text-ink-soft text-sm font-medium">No sessions yet</p>
              <p className="text-muted text-xs mt-1">Finish your first interview to start tracking progress here.</p>
            </div>
          ) : (
            <div className="space-y-3.5 stagger">
              {recentSessions.map((s) => (
                <div key={s.sessionId} className="surface-quiet p-4 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-semibold text-ink text-[0.95rem]">{s.targetRole || s.domain}</p>
                      <p className="text-xs text-muted mt-0.5">
                        {s.experienceLevel} ·{" "}
                        {new Date(s.createdAt).toLocaleDateString("en-US", { month: "short", day: "numeric" })}
                      </p>
                    </div>
                    <span className={`font-display text-[1.7rem] leading-none font-semibold ${scoreColor(s.overallScore)}`} style={{ letterSpacing: "-0.03em" }}>
                      {s.overallScore}
                      <span className="text-xs text-muted font-sans font-normal">/100</span>
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5 text-center text-xs">
                    {DIMENSIONS.map((d) => (
                      <div key={d.key} className={`${d.bg} ${d.fg} rounded-[9px] py-1.5`}>
                        <div className="font-bold text-[0.95rem]">{s.averages[d.key]}</div>
                        <div className="opacity-70 text-[0.68rem] font-medium">{d.label}</div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}

          {profile?.resume?.skills?.length > 0 && (
            <div className="surface-quiet p-4">
              <p className="text-xs font-semibold text-ink-soft mb-2.5 flex items-center gap-1.5">
                <IconDocument size={15} /> Resume on file
              </p>
              <div className="flex flex-wrap gap-1.5">
                {profile.resume.skills.map((sk) => (
                  <span key={sk} className="chip bg-wash text-ink-soft">{sk}</span>
                ))}
              </div>
              {profile.resume.yearsExperience > 0 && (
                <p className="text-xs text-muted mt-2.5">
                  {profile.resume.yearsExperience} year(s) of experience detected
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
