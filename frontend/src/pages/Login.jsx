import { useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import api from "../api.js";
import AuthShell from "../components/AuthShell.jsx";
import { IconAlert } from "../components/icons.jsx";

export default function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const { data } = await api.post("/auth/login", { email, password });
      localStorage.setItem("token", data.token);
      localStorage.setItem("user", JSON.stringify(data.user));
      navigate("/");
    } catch (err) {
      setError(err.response?.data?.message || "Login failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthShell>
      <div className="mb-8">
        <h2 className="headline text-[2.4rem]">Welcome back.</h2>
        <p className="mt-2 text-muted text-[0.95rem]">Pick up where your last session left off.</p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-5">
        <div>
          <label className="field-label" htmlFor="login-email">Email</label>
          <input
            id="login-email"
            className="field text-[0.95rem]"
            type="email"
            placeholder="you@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </div>
        <div>
          <label className="field-label" htmlFor="login-password">Password</label>
          <input
            id="login-password"
            className="field text-[0.95rem]"
            type="password"
            placeholder="Your password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
        </div>
        {error && (
          <p className="status status-bad text-sm px-3.5 py-2.5 flex items-center gap-2">
            <IconAlert size={16} /> {error}
          </p>
        )}
        <button type="submit" disabled={loading} className="btn btn-primary w-full py-3 text-[0.95rem]">
          {loading ? "Signing in…" : "Log in"}
        </button>
      </form>

      <p className="text-sm text-muted mt-6">
        New here? <Link to="/signup" className="link-coral">Create an account</Link>
      </p>
    </AuthShell>
  );
}
