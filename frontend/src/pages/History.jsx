import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import api from "../api.js";
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  BarChart,
  Bar,
  Legend,
} from "recharts";
import { IconArrowRight, IconTrend, IconChart } from "../components/icons.jsx";

const DIM = {
  presence: "#236077",
  delivery: "#0c8179",
  relevance: "#d79d2c",
};

export default function History() {
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    fetchHistory();
  }, []);

  async function fetchHistory() {
    try {
      setLoading(true);
      const { data } = await api.get("/interview/history");
      setHistory(data.history || []);
    } catch (err) {
      console.error(err);
      setError("Failed to load interview history.");
    } finally {
      setLoading(false);
    }
  }

  if (loading) {
    return (
      <div className="max-w-5xl mx-auto px-5 py-20 text-center">
        <p className="text-muted font-medium">Loading session history…</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="max-w-5xl mx-auto px-5 py-20 text-center">
        <p className="text-danger font-medium">{error}</p>
        <button onClick={fetchHistory} className="btn btn-ghost mt-4 px-4 py-2 text-sm">Retry</button>
      </div>
    );
  }

  if (history.length === 0) {
    return (
      <div className="history-page max-w-xl mx-auto px-5 py-20">
        <div className="surface p-9 text-center">
          <h1 className="headline text-[1.7rem]">No completed sessions yet</h1>
          <p className="text-muted text-sm mt-2.5 mb-7 measure mx-auto">
            Finish your first mock interview to see score progression and a breakdown of your presence, delivery, and answer relevance over time.
          </p>
          <Link to="/" className="btn btn-primary px-6 py-3 text-sm">
            Start an interview <IconArrowRight size={17} />
          </Link>
        </div>
      </div>
    );
  }

  // Time-series trend (chronological)
  const trendData = [...history].reverse().map((session, index) => ({
    name: `Session ${index + 1}`,
    date: new Date(session.createdAt).toLocaleDateString("en-US", { month: "short", day: "numeric" }),
    score: session.overallScore,
    role: session.targetRole || session.domain,
  }));

  // Dimension averages (last 5)
  const dimensionData = history.slice(0, 5).reverse().map((session, index) => ({
    name: `S${index + 1}`,
    Presence: session.averages.facial,
    Delivery: session.averages.speech,
    Relevance: session.averages.nlp,
  }));

  const scoreColor = (s) => (s >= 75 ? "text-teal" : s >= 50 ? "text-saffron-ink" : "text-danger");

  return (
    <div className="history-page max-w-6xl mx-auto px-5 sm:px-8 py-10 space-y-9">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="headline text-[clamp(1.9rem,3.2vw,2.6rem)]">Your progress</h1>
          <p className="text-muted text-[0.95rem] mt-1.5">
            Score trends and evaluation breakdowns across {history.length} completed session{history.length > 1 ? "s" : ""}.
          </p>
        </div>
        <Link to="/" className="btn btn-primary px-4 py-2.5 text-sm">
          New interview <IconArrowRight size={16} />
        </Link>
      </div>

      {/* Analytics */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="surface p-6">
          <h3 className="text-[0.82rem] font-semibold text-ink-soft mb-5 flex items-center gap-2">
            <IconTrend size={16} className="text-coral" /> Overall score trend
          </h3>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={trendData} margin={{ top: 4, right: 8, left: -18, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="date" tickLine={false} axisLine={false} />
                <YAxis domain={[0, 100]} tickLine={false} axisLine={false} />
                <Tooltip cursor={{ stroke: "#dbe4e1" }} />
                <Line
                  type="monotone"
                  dataKey="score"
                  stroke="#e5664d"
                  strokeWidth={2.5}
                  dot={{ r: 4, fill: "#e5664d", strokeWidth: 0 }}
                  activeDot={{ r: 6, fill: "#bb4938", strokeWidth: 0 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="surface p-6">
          <h3 className="text-[0.82rem] font-semibold text-ink-soft mb-5 flex items-center gap-2">
            <IconChart size={16} className="text-coral" /> Presence · Delivery · Relevance
          </h3>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={dimensionData} margin={{ top: 4, right: 8, left: -18, bottom: 0 }} barGap={2}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="name" tickLine={false} axisLine={false} />
                <YAxis domain={[0, 100]} tickLine={false} axisLine={false} />
                <Tooltip cursor={{ fill: "rgba(219,228,225,0.4)" }} />
                <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12, paddingTop: 6 }} />
                <Bar dataKey="Presence" fill={DIM.presence} radius={[3, 3, 0, 0]} maxBarSize={22} />
                <Bar dataKey="Delivery" fill={DIM.delivery} radius={[3, 3, 0, 0]} maxBarSize={22} />
                <Bar dataKey="Relevance" fill={DIM.relevance} radius={[3, 3, 0, 0]} maxBarSize={22} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Sessions list */}
      <div className="space-y-4">
        <h2 className="headline text-[1.4rem]">All sessions</h2>
        <div className="space-y-3.5">
          {history.map((session) => (
            <div key={session.sessionId} className="surface-quiet p-5 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 className="font-display text-[1.2rem] font-semibold text-ink" style={{ letterSpacing: "-0.02em" }}>
                    {session.targetRole || session.domain}
                  </h3>
                  <p className="text-xs text-muted mt-1">
                    {session.domain} · {session.experienceLevel} ·{" "}
                    {new Date(session.createdAt).toLocaleDateString("en-US", {
                      year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit",
                    })}
                  </p>
                </div>
                <div className="text-right">
                  <span className={`font-display text-[1.9rem] leading-none font-semibold ${scoreColor(session.overallScore)}`} style={{ letterSpacing: "-0.03em" }}>
                    {session.overallScore}
                    <span className="text-sm text-muted font-sans font-normal">/100</span>
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap gap-2 text-xs">
                <span className="chip bg-blue-soft text-blue-ink px-2.5 py-1">Presence {session.averages.facial}</span>
                <span className="chip bg-teal-soft text-teal-ink px-2.5 py-1">Delivery {session.averages.speech}</span>
                <span className="chip bg-saffron-soft text-saffron-ink px-2.5 py-1">Relevance {session.averages.nlp}</span>
              </div>

              {session.guidance && (
                <div className="rounded-control bg-wash px-4 py-3 text-sm text-ink-soft leading-relaxed">
                  <span className="font-semibold text-ink">Key recommendation. </span>
                  {session.guidance}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
