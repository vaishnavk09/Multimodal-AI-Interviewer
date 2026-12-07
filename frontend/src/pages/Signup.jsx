import { useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import api from "../api.js";
import AuthShell from "../components/AuthShell.jsx";
import { IconAlert } from "../components/icons.jsx";

export default function Signup() {
  const [form, setForm] = useState({ name: "", email: "", password: "", domain: "Software Engineering" });
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  function update(key) {
    return (e) => setForm({ ...form, [key]: e.target.value });
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const { data } = await api.post("/auth/signup", form);
      localStorage.setItem("token", data.token);
      localStorage.setItem("user", JSON.stringify(data.user));
      navigate("/");
    } catch (err) {
      setError(err.response?.data?.message || "Signup failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthShell>
      <div className="mb-8">
        <h2 className="headline text-[2.4rem]">Start practicing.</h2>
        <p className="mt-2 text-muted text-[0.95rem]">Two minutes to set up your first mock interview.</p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="field-label" htmlFor="su-name">Full name</label>
          <input id="su-name" className="field text-[0.95rem]" placeholder="Jordan Rivera" value={form.name} onChange={update("name")} required />
        </div>
        <div>
          <label className="field-label" htmlFor="su-email">Email</label>
          <input id="su-email" className="field text-[0.95rem]" type="email" placeholder="you@example.com" value={form.email} onChange={update("email")} required />
        </div>
        <div>
          <label className="field-label" htmlFor="su-password">Password</label>
          <input id="su-password" className="field text-[0.95rem]" type="password" placeholder="At least 8 characters" value={form.password} onChange={update("password")} required />
        </div>
        <div>
          <label className="field-label" htmlFor="su-domain">Primary focus</label>
          <select id="su-domain" className="field text-[0.95rem]" value={form.domain} onChange={update("domain")}>
            <option>Software Engineering</option>
            <option>Data Science</option>
            <option>General</option>
          </select>
        </div>
        {error && (
          <p className="status status-bad text-sm px-3.5 py-2.5 flex items-center gap-2">
            <IconAlert size={16} /> {error}
          </p>
        )}
        <button type="submit" disabled={loading} className="btn btn-primary w-full py-3 text-[0.95rem]">
          {loading ? "Creating account…" : "Create account"}
        </button>
      </form>

      <p className="text-sm text-muted mt-6">
        Already have an account? <Link to="/login" className="link-coral">Log in</Link>
      </p>
    </AuthShell>
  );
}
