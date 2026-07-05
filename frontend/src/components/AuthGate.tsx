"use client";

import { useEffect, useState } from "react";
import { ApiError, login, register, type AuthUser } from "@/lib/api";
import { BoardDashboard } from "@/components/BoardDashboard";
import { KanbanBoard } from "@/components/KanbanBoard";

type View = "login" | "register" | "dashboard" | "board";

const TOKEN_KEY = "pm_token";
const USER_KEY = "pm_user";

export const AuthGate = () => {
  const [view, setView] = useState<View>("login");
  const [token, setToken] = useState("");
  const [user, setUser] = useState<AuthUser | null>(null);
  const [activeBoardId, setActiveBoardId] = useState<string | null>(null);

  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    const savedToken = localStorage.getItem(TOKEN_KEY);
    const savedUser = localStorage.getItem(USER_KEY);
    if (savedToken && savedUser) {
      try {
        setToken(savedToken);
        setUser(JSON.parse(savedUser) as AuthUser);
        setView("dashboard");
      } catch {
        localStorage.removeItem(TOKEN_KEY);
        localStorage.removeItem(USER_KEY);
      }
    }
  }, []);

  const handleAuth = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");

    if (view === "register" && password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setIsSubmitting(true);
    try {
      const fn = view === "login" ? login : register;
      const result = await fn(username, password);
      localStorage.setItem(TOKEN_KEY, result.token);
      localStorage.setItem(USER_KEY, JSON.stringify(result.user));
      setToken(result.token);
      setUser(result.user);
      setView("dashboard");
      setUsername("");
      setPassword("");
      setConfirmPassword("");
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError("Something went wrong. Please try again.");
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleLogout = () => {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
    setToken("");
    setUser(null);
    setView("login");
    setActiveBoardId(null);
  };

  const openBoard = (boardId: string) => {
    setActiveBoardId(boardId);
    setView("board");
  };

  const backToDashboard = () => {
    setActiveBoardId(null);
    setView("dashboard");
  };

  if (view === "dashboard" && token && user) {
    return (
      <BoardDashboard
        token={token}
        user={user}
        onOpenBoard={openBoard}
        onLogout={handleLogout}
      />
    );
  }

  if (view === "board" && token && user && activeBoardId) {
    return (
      <KanbanBoard
        token={token}
        user={user}
        boardId={activeBoardId}
        onBack={backToDashboard}
        onLogout={handleLogout}
      />
    );
  }

  const isLogin = view === "login";

  return (
    <main className="flex min-h-screen items-center justify-center bg-[var(--surface)] px-6 py-12">
      <section className="w-full max-w-md rounded-3xl border border-[var(--stroke)] bg-white p-8 shadow-[var(--shadow)]">
        <p className="text-xs font-semibold uppercase tracking-[0.35em] text-[var(--gray-text)]">
          Project management
        </p>
        <h1 className="mt-3 font-display text-3xl font-semibold text-[var(--navy-dark)]">
          {isLogin ? "Sign in" : "Create account"}
        </h1>
        <form className="mt-6 space-y-4" onSubmit={(e) => void handleAuth(e)}>
          <div>
            <label
              htmlFor="username"
              className="mb-1 block text-sm font-medium text-[var(--navy-dark)]"
            >
              Username
            </label>
            <input
              id="username"
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="w-full rounded-2xl border border-[var(--stroke)] px-4 py-3 outline-none focus:border-[var(--primary-blue)]"
            />
          </div>
          <div>
            <label
              htmlFor="password"
              className="mb-1 block text-sm font-medium text-[var(--navy-dark)]"
            >
              Password
            </label>
            <input
              id="password"
              type="password"
              autoComplete={isLogin ? "current-password" : "new-password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-2xl border border-[var(--stroke)] px-4 py-3 outline-none focus:border-[var(--primary-blue)]"
            />
          </div>
          {!isLogin && (
            <div>
              <label
                htmlFor="confirm-password"
                className="mb-1 block text-sm font-medium text-[var(--navy-dark)]"
              >
                Confirm password
              </label>
              <input
                id="confirm-password"
                type="password"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="w-full rounded-2xl border border-[var(--stroke)] px-4 py-3 outline-none focus:border-[var(--primary-blue)]"
              />
            </div>
          )}
          {error ? <p className="text-sm text-red-600">{error}</p> : null}
          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full rounded-2xl bg-[var(--purple-secondary)] px-4 py-3 text-sm font-semibold text-white disabled:opacity-60"
          >
            {isSubmitting ? "Please wait…" : isLogin ? "Sign in" : "Create account"}
          </button>
        </form>
        <p className="mt-5 text-center text-sm text-[var(--gray-text)]">
          {isLogin ? "No account?" : "Already have an account?"}{" "}
          <button
            type="button"
            onClick={() => {
              setView(isLogin ? "register" : "login");
              setError("");
            }}
            className="font-semibold text-[var(--primary-blue)] hover:underline"
          >
            {isLogin ? "Create one" : "Sign in"}
          </button>
        </p>
      </section>
    </main>
  );
};
