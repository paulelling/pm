"use client";

import { useState } from "react";
import { KanbanBoard } from "@/components/KanbanBoard";

const VALID_USERNAME = "user";
const VALID_PASSWORD = "password";

export const AuthGate = () => {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [authToken, setAuthToken] = useState("");
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (username === VALID_USERNAME && password === VALID_PASSWORD) {
      setAuthToken(btoa(`${username}:${password}`));
      setError("");
      setIsAuthenticated(true);
      return;
    }

    setError("Invalid username or password.");
  };

  const handleLogout = () => {
    setIsAuthenticated(false);
    setAuthToken("");
    setUsername("");
    setPassword("");
  };

  if (isAuthenticated) {
    return (
      <div>
        <header className="flex items-center justify-between border-b border-[var(--stroke)] bg-white px-6 py-4">
          <h1 className="font-display text-2xl font-semibold text-[var(--navy-dark)]">
            Kanban Studio
          </h1>
          <button
            type="button"
            onClick={handleLogout}
            className="rounded-full bg-[var(--purple-secondary)] px-4 py-2 text-sm font-semibold text-white"
          >
            Log out
          </button>
        </header>
        <KanbanBoard userId={username} authToken={authToken} />
      </div>
    );
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[var(--surface)] px-6 py-12">
      <section className="w-full max-w-md rounded-3xl border border-[var(--stroke)] bg-white p-8 shadow-[var(--shadow)]">
        <p className="text-xs font-semibold uppercase tracking-[0.35em] text-[var(--gray-text)]">
          Project board
        </p>
        <h1 className="mt-3 font-display text-3xl font-semibold text-[var(--navy-dark)]">
          Sign in
        </h1>
        <form className="mt-6 space-y-4" onSubmit={handleSubmit}>
          <div>
            <label htmlFor="username" className="mb-1 block text-sm font-medium text-[var(--navy-dark)]">
              Username
            </label>
            <input
              id="username"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              className="w-full rounded-2xl border border-[var(--stroke)] px-4 py-3 outline-none focus:border-[var(--primary-blue)]"
            />
          </div>
          <div>
            <label htmlFor="password" className="mb-1 block text-sm font-medium text-[var(--navy-dark)]">
              Password
            </label>
            <input
              id="password"
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className="w-full rounded-2xl border border-[var(--stroke)] px-4 py-3 outline-none focus:border-[var(--primary-blue)]"
            />
          </div>
          {error ? (
            <p className="text-sm text-red-600">{error}</p>
          ) : null}
          <button
            type="submit"
            className="w-full rounded-2xl bg-[var(--purple-secondary)] px-4 py-3 text-sm font-semibold text-white"
          >
            Sign in
          </button>
        </form>
      </section>
    </main>
  );
};
