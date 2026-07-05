"use client";

import { useCallback, useEffect, useState } from "react";
import { ApiError, createBoard, deleteBoard, listBoards, updateBoard, type AuthUser, type BoardSummary } from "@/lib/api";

type Props = {
  token: string;
  user: AuthUser;
  onOpenBoard: (boardId: string) => void;
  onLogout: () => void;
};

const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });

export const BoardDashboard = ({ token, user, onOpenBoard, onLogout }: Props) => {
  const [boards, setBoards] = useState<BoardSummary[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");

  const [showCreate, setShowCreate] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newDescription, setNewDescription] = useState("");
  const [isCreating, setIsCreating] = useState(false);

  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameTitle, setRenameTitle] = useState("");
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);

  const loadBoards = useCallback(async () => {
    setIsLoading(true);
    setError("");
    try {
      const result = await listBoards(token);
      setBoards(result.boards);
    } catch {
      setError("Unable to load boards.");
    } finally {
      setIsLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void loadBoards();
  }, [loadBoards]);

  const handleCreate = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!newTitle.trim()) return;
    setIsCreating(true);
    try {
      const board = await createBoard(token, newTitle.trim(), newDescription.trim());
      setShowCreate(false);
      setNewTitle("");
      setNewDescription("");
      await loadBoards();
      onOpenBoard(board.id);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Unable to create board.");
    } finally {
      setIsCreating(false);
    }
  };

  const handleRename = async (boardId: string) => {
    if (!renameTitle.trim()) return;
    try {
      await updateBoard(token, boardId, { title: renameTitle.trim() });
      setRenamingId(null);
      await loadBoards();
    } catch {
      setError("Unable to rename board.");
    }
  };

  const handleDelete = async (boardId: string) => {
    try {
      await deleteBoard(token, boardId);
      setDeleteConfirmId(null);
      await loadBoards();
    } catch {
      setError("Unable to delete board.");
    }
  };

  return (
    <div className="relative min-h-screen overflow-hidden">
      <div className="pointer-events-none absolute left-0 top-0 h-[420px] w-[420px] -translate-x-1/3 -translate-y-1/3 rounded-full bg-[radial-gradient(circle,_rgba(32,157,215,0.2)_0%,_transparent_70%)]" />
      <div className="pointer-events-none absolute bottom-0 right-0 h-[420px] w-[420px] translate-x-1/4 translate-y-1/4 rounded-full bg-[radial-gradient(circle,_rgba(117,57,145,0.15)_0%,_transparent_70%)]" />

      <header className="relative border-b border-[var(--stroke)] bg-white px-6 py-4">
        <div className="mx-auto flex max-w-[1200px] items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="h-2 w-8 rounded-full bg-[var(--accent-yellow)]" />
            <span className="font-display text-xl font-semibold text-[var(--navy-dark)]">
              Kanban Studio
            </span>
          </div>
          <div className="flex items-center gap-4">
            <span className="text-sm text-[var(--gray-text)]">
              {user.username}
            </span>
            <button
              type="button"
              onClick={onLogout}
              className="rounded-xl border border-[var(--stroke)] px-4 py-2 text-sm font-semibold text-[var(--navy-dark)] transition hover:bg-[var(--surface)]"
            >
              Log out
            </button>
          </div>
        </div>
      </header>

      <main className="relative mx-auto max-w-[1200px] px-6 py-10">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="font-display text-3xl font-semibold text-[var(--navy-dark)]">
              My Boards
            </h1>
            <p className="mt-1 text-sm text-[var(--gray-text)]">
              {boards.length} board{boards.length !== 1 ? "s" : ""}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="flex items-center gap-2 rounded-2xl bg-[var(--purple-secondary)] px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:opacity-90"
          >
            <svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor">
              <path d="M7 1v12M1 7h12" stroke="currentColor" strokeWidth="2" strokeLinecap="round" fill="none" />
            </svg>
            New board
          </button>
        </div>

        {error ? (
          <p className="mt-4 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
          </p>
        ) : null}

        {isLoading ? (
          <p className="mt-12 text-center text-sm text-[var(--gray-text)]">Loading boards…</p>
        ) : boards.length === 0 ? (
          <div className="mt-16 flex flex-col items-center gap-4 text-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-3xl bg-[var(--surface)] text-3xl">
              <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="var(--gray-text)" strokeWidth="1.5" strokeLinecap="round">
                <rect x="3" y="3" width="18" height="18" rx="3" />
                <path d="M9 3v18M15 3v18M3 9h18M3 15h18" />
              </svg>
            </div>
            <p className="font-display text-lg font-semibold text-[var(--navy-dark)]">No boards yet</p>
            <p className="text-sm text-[var(--gray-text)]">Create your first board to get started</p>
            <button
              type="button"
              onClick={() => setShowCreate(true)}
              className="rounded-2xl bg-[var(--purple-secondary)] px-5 py-2.5 text-sm font-semibold text-white"
            >
              Create board
            </button>
          </div>
        ) : (
          <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {boards.map((board) => (
              <div
                key={board.id}
                className="group relative flex flex-col rounded-3xl border border-[var(--stroke)] bg-white p-6 shadow-[var(--shadow)] transition hover:shadow-lg"
              >
                {renamingId === board.id ? (
                  <div className="flex gap-2">
                    <input
                      autoFocus
                      value={renameTitle}
                      onChange={(e) => setRenameTitle(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") void handleRename(board.id);
                        if (e.key === "Escape") setRenamingId(null);
                      }}
                      className="flex-1 rounded-xl border border-[var(--primary-blue)] px-3 py-1.5 text-sm outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => void handleRename(board.id)}
                      className="rounded-xl bg-[var(--primary-blue)] px-3 py-1.5 text-xs font-semibold text-white"
                    >
                      Save
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => onOpenBoard(board.id)}
                    className="text-left"
                  >
                    <div className="mb-3 h-1.5 w-10 rounded-full bg-[var(--accent-yellow)]" />
                    <h2 className="font-display text-lg font-semibold text-[var(--navy-dark)] group-hover:text-[var(--primary-blue)] transition-colors">
                      {board.title}
                    </h2>
                    {board.description && (
                      <p className="mt-1 line-clamp-2 text-sm text-[var(--gray-text)]">
                        {board.description}
                      </p>
                    )}
                  </button>
                )}

                <div className="mt-4 flex items-center justify-between">
                  <span className="text-xs text-[var(--gray-text)]">
                    {board.card_count} card{board.card_count !== 1 ? "s" : ""} &middot; {formatDate(board.created_at)}
                  </span>
                  <div className="flex items-center gap-1 opacity-0 transition-opacity group-hover:opacity-100">
                    <button
                      type="button"
                      onClick={() => {
                        setRenamingId(board.id);
                        setRenameTitle(board.title);
                      }}
                      className="flex h-7 w-7 items-center justify-center rounded-full text-[var(--gray-text)] transition hover:bg-[var(--surface)] hover:text-[var(--navy-dark)]"
                      aria-label={`Rename ${board.title}`}
                    >
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                        <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                        <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
                      </svg>
                    </button>
                    {deleteConfirmId === board.id ? (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => void handleDelete(board.id)}
                          className="rounded-lg bg-red-500 px-2 py-1 text-xs font-semibold text-white"
                        >
                          Delete
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteConfirmId(null)}
                          className="rounded-lg border border-[var(--stroke)] px-2 py-1 text-xs font-semibold text-[var(--gray-text)]"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setDeleteConfirmId(board.id)}
                        className="flex h-7 w-7 items-center justify-center rounded-full text-[var(--gray-text)] transition hover:bg-red-50 hover:text-red-500"
                        aria-label={`Delete ${board.title}`}
                      >
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                          <polyline points="3 6 5 6 21 6" />
                          <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
                          <path d="M10 11v6M14 11v6" />
                          <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
                        </svg>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </main>

      {showCreate && (
        <div role="dialog" aria-modal="true" aria-label="New board" className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-3xl bg-white p-8 shadow-2xl">
            <h2 className="font-display text-2xl font-semibold text-[var(--navy-dark)]">
              New board
            </h2>
            <form className="mt-5 space-y-4" onSubmit={(e) => void handleCreate(e)}>
              <div>
                <label className="mb-1 block text-sm font-medium text-[var(--navy-dark)]">
                  Board name
                </label>
                <input
                  autoFocus
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="e.g. Q3 Roadmap"
                  className="w-full rounded-2xl border border-[var(--stroke)] px-4 py-3 outline-none focus:border-[var(--primary-blue)]"
                />
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium text-[var(--navy-dark)]">
                  Description
                  <span className="ml-1 font-normal text-[var(--gray-text)]">(optional)</span>
                </label>
                <textarea
                  value={newDescription}
                  onChange={(e) => setNewDescription(e.target.value)}
                  rows={2}
                  placeholder="What is this board for?"
                  className="w-full resize-none rounded-2xl border border-[var(--stroke)] px-4 py-3 text-sm outline-none focus:border-[var(--primary-blue)]"
                />
              </div>
              <div className="flex gap-3 pt-1">
                <button
                  type="submit"
                  disabled={isCreating || !newTitle.trim()}
                  className="flex-1 rounded-2xl bg-[var(--purple-secondary)] py-3 text-sm font-semibold text-white disabled:opacity-50"
                >
                  {isCreating ? "Creating…" : "Create board"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowCreate(false);
                    setNewTitle("");
                    setNewDescription("");
                  }}
                  className="flex-1 rounded-2xl border border-[var(--stroke)] py-3 text-sm font-semibold text-[var(--navy-dark)]"
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
