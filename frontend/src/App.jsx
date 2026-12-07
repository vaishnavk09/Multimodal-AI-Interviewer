import { useState, useEffect } from "react";
import { Routes, Route, Link, Navigate, useNavigate, useLocation } from "react-router-dom";
import Login from "./pages/Login.jsx";
import Signup from "./pages/Signup.jsx";
import Dashboard from "./pages/Dashboard.jsx";
import Interview from "./pages/Interview.jsx";
import History from "./pages/History.jsx";
import { IconLogomark, IconLogout } from "./components/icons.jsx";

function isAuthed() {
  return Boolean(localStorage.getItem("token"));
}

function Protected({ children }) {
  return isAuthed() ? children : <Navigate to="/login" replace />;
}

function NavBar() {
  const [user, setUser] = useState(null);
  const navigate = useNavigate();
  const { pathname } = useLocation();

  useEffect(() => {
    const stored = localStorage.getItem("user");
    if (stored) {
      try { setUser(JSON.parse(stored)); } catch {}
    }
  }, []);

  function logout() {
    localStorage.removeItem("token");
    localStorage.removeItem("user");
    navigate("/login");
  }

  const isActive = (to) => (to === "/" ? pathname === "/" : pathname.startsWith(to));

  return (
    <nav className="site-nav sticky top-0 z-30">
      <div className="max-w-6xl mx-auto flex items-center justify-between px-5 sm:px-8 h-[68px]">
        <Link to="/" className="flex items-center gap-2.5">
          <span className="brand-mark"><IconLogomark size={30} /></span>
          <span className="brand-name text-[1.18rem]">InterviewCoach</span>
        </Link>

        <div className="flex items-center gap-6 sm:gap-7 text-[0.9rem]">
          {isAuthed() ? (
            <>
              <Link to="/" className={`nav-link ${isActive("/") ? "is-active" : ""}`}>
                New practice
              </Link>
              <Link to="/history" className={`nav-link ${isActive("/history") ? "is-active" : ""}`}>
                History
              </Link>
              {user?.name && (
                <span className="user-chip hidden sm:inline-flex items-center text-xs text-muted border border-line bg-paper px-2.5 py-1 rounded-full">
                  {user.name}
                </span>
              )}
              <button onClick={logout} className="btn btn-ghost text-sm px-3.5 py-2">
                <IconLogout size={16} /> Log out
              </button>
            </>
          ) : (
            <>
              <Link to="/login" className={`nav-link ${isActive("/login") ? "is-active" : ""}`}>
                Log in
              </Link>
              <Link to="/signup" className="btn btn-primary text-sm px-4 py-2">
                Create account
              </Link>
            </>
          )}
        </div>
      </div>
    </nav>
  );
}

export default function App() {
  return (
    <div className="app-shell">
      <NavBar />
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/signup" element={<Signup />} />
        <Route path="/" element={<Protected><Dashboard /></Protected>} />
        <Route path="/history" element={<Protected><History /></Protected>} />
        <Route path="/interview/:sessionId" element={<Protected><Interview /></Protected>} />
      </Routes>
    </div>
  );
}
