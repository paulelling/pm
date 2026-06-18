"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  useSensor,
  useSensors,
  closestCorners,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { KanbanColumn } from "@/components/KanbanColumn";
import { KanbanCardPreview } from "@/components/KanbanCardPreview";
import { createId, initialData, moveCard, type BoardData } from "@/lib/kanban";

const boardToPayload = (userId: string, board: BoardData) => ({
  user_id: userId,
  columns: board.columns.map((column, index) => ({
    id: column.id,
    title: column.title,
    position: index,
  })),
  cards: board.columns.flatMap((column) =>
    column.cardIds.map((cardId, index) => {
      const card = board.cards[cardId];
      return {
        id: card.id,
        column_id: column.id,
        title: card.title,
        details: card.details,
        position: index,
      };
    })
  ),
});

const payloadToBoard = (payload: {
  board: {
    columns: Array<{ id: string; title: string; position: number }>;
    cards: Array<{
      id: string;
      column_id: string;
      title: string;
      details: string;
      position: number;
    }>;
  };
}): BoardData => {
  const cards = Object.fromEntries(
    payload.board.cards.map((card) => [
      card.id,
      {
        id: card.id,
        title: card.title,
        details: card.details,
      },
    ])
  );

  const columns = payload.board.columns.map((column) => ({
    id: column.id,
    title: column.title,
    cardIds: payload.board.cards
      .filter((card) => card.column_id === column.id)
      .sort((a, b) => a.position - b.position)
      .map((card) => card.id),
  }));

  return { columns, cards };
};

export const KanbanBoard = ({
  userId,
  authToken,
}: {
  userId: string;
  authToken: string;
}) => {
  const [board, setBoard] = useState<BoardData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [activeCardId, setActiveCardId] = useState<string | null>(null);
  const [isChatOpen, setIsChatOpen] = useState(false);
  const [chatInput, setChatInput] = useState("");
  const [chatMessages, setChatMessages] = useState<
    Array<{ role: "user" | "assistant"; content: string }>
  >([]);
  const [chatError, setChatError] = useState("");
  const [isChatLoading, setIsChatLoading] = useState(false);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 6 },
    })
  );

  const authHeader = { Authorization: `Basic ${authToken}` };

  // Debounced persist: coalesces rapid mutations into a single PUT request.
  const persistTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latestBoardRef = useRef<BoardData | null>(null);

  const persistBoard = useCallback(
    (nextBoard: BoardData): void => {
      latestBoardRef.current = nextBoard;
      if (persistTimerRef.current !== null) {
        clearTimeout(persistTimerRef.current);
      }
      persistTimerRef.current = setTimeout(async () => {
        const boardToSave = latestBoardRef.current;
        if (!boardToSave) return;
        try {
          const response = await fetch(
            `/api/boards/${encodeURIComponent(userId)}`,
            {
              method: "PUT",
              headers: { "Content-Type": "application/json", ...authHeader },
              body: JSON.stringify(boardToPayload(userId, boardToSave)),
            }
          );
          if (!response.ok) {
            setError("Unable to save board updates.");
          }
        } catch {
          setError("Unable to save board updates.");
        }
      }, 300);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [userId, authToken]
  );

  const loadBoard = useCallback(async () => {
    setIsLoading(true);
    setError("");

    try {
      const response = await fetch(
        `/api/boards/${encodeURIComponent(userId)}`,
        { headers: authHeader }
      );

      if (response.status === 404) {
        const fallbackBoard = initialData;
        persistBoard(fallbackBoard);
        setBoard(fallbackBoard);
        return;
      }

      if (!response.ok) {
        throw new Error("Unable to load board.");
      }

      const data = await response.json();
      setBoard(payloadToBoard(data));
    } catch {
      setError("Unable to load board.");
    } finally {
      setIsLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, authToken, persistBoard]);

  useEffect(() => {
    void loadBoard();
  }, [loadBoard]);

  const handleDragStart = (event: DragStartEvent) => {
    setActiveCardId(event.active.id as string);
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    setActiveCardId(null);

    if (!over || active.id === over.id || !board) {
      return;
    }

    const nextBoard = {
      ...board,
      columns: moveCard(board.columns, active.id as string, over.id as string),
    };
    setBoard(nextBoard);
    persistBoard(nextBoard);
  };

  const handleRenameColumn = (columnId: string, title: string) => {
    if (!board) return;

    const nextBoard = {
      ...board,
      columns: board.columns.map((column) =>
        column.id === columnId ? { ...column, title } : column
      ),
    };
    setBoard(nextBoard);
    persistBoard(nextBoard);
  };

  const handleAddCard = (columnId: string, title: string, details: string) => {
    if (!board) return;

    const id = createId("card");
    const nextBoard = {
      ...board,
      cards: {
        ...board.cards,
        [id]: { id, title, details: details || "No details yet." },
      },
      columns: board.columns.map((column) =>
        column.id === columnId
          ? { ...column, cardIds: [...column.cardIds, id] }
          : column
      ),
    };
    setBoard(nextBoard);
    persistBoard(nextBoard);
  };

  const handleDeleteCard = (columnId: string, cardId: string) => {
    if (!board) return;

    const nextBoard = {
      ...board,
      cards: Object.fromEntries(
        Object.entries(board.cards).filter(([id]) => id !== cardId)
      ),
      columns: board.columns.map((column) =>
        column.id === columnId
          ? {
              ...column,
              cardIds: column.cardIds.filter((id) => id !== cardId),
            }
          : column
      ),
    };
    setBoard(nextBoard);
    persistBoard(nextBoard);
  };

  const sendChatPrompt = async () => {
    if (!chatInput.trim() || isChatLoading) {
      return;
    }

    const prompt = chatInput.trim();
    setChatInput("");
    setChatError("");
    setIsChatLoading(true);

    const messagesBeforeRequest = chatMessages;
    const nextMessages = [
      ...chatMessages,
      { role: "user" as const, content: prompt },
    ];
    setChatMessages(nextMessages);

    try {
      const response = await fetch(
        `/api/ai/boards/${encodeURIComponent(userId)}/chat`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json", ...authHeader },
          body: JSON.stringify({ prompt, history: nextMessages }),
        }
      );

      if (!response.ok) {
        throw new Error("Unable to send message.");
      }

      const data = await response.json();
      const assistantMessage = data.message || "No response returned.";
      setChatMessages((prev) => [
        ...prev,
        { role: "assistant", content: assistantMessage },
      ]);

      if (data.updates) {
        const applyResponse = await fetch(
          `/api/ai/boards/${encodeURIComponent(userId)}/apply`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json", ...authHeader },
            body: JSON.stringify({
              message: assistantMessage,
              updates: data.updates,
            }),
          }
        );

        if (!applyResponse.ok) {
          throw new Error("Unable to apply AI updates.");
        }

        await loadBoard();
      }
    } catch {
      setChatError("Unable to send message.");
      setChatMessages(messagesBeforeRequest);
    } finally {
      setIsChatLoading(false);
    }
  };

  const activeCard = activeCardId ? board?.cards[activeCardId] ?? null : null;

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--surface)]">
        <p className="text-sm text-[var(--gray-text)]">Loading board…</p>
      </div>
    );
  }

  if (!board) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--surface)] px-6">
        <p className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error || "Unable to load board."}
        </p>
      </div>
    );
  }

  return (
    <div className="relative overflow-hidden">
      <div className="pointer-events-none absolute left-0 top-0 h-[420px] w-[420px] -translate-x-1/3 -translate-y-1/3 rounded-full bg-[radial-gradient(circle,_rgba(32,157,215,0.25)_0%,_rgba(32,157,215,0.05)_55%,_transparent_70%)]" />
      <div className="pointer-events-none absolute bottom-0 right-0 h-[520px] w-[520px] translate-x-1/4 translate-y-1/4 rounded-full bg-[radial-gradient(circle,_rgba(117,57,145,0.18)_0%,_rgba(117,57,145,0.05)_55%,_transparent_75%)]" />

      <main className="relative mx-auto flex min-h-screen max-w-[1500px] flex-col gap-10 px-6 pb-16 pt-12">
        <header className="flex flex-col gap-6 rounded-[32px] border border-[var(--stroke)] bg-white/80 p-8 shadow-[var(--shadow)] backdrop-blur">
          <div className="flex flex-wrap items-start justify-between gap-6">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.35em] text-[var(--gray-text)]">
                Single Board Kanban
              </p>
              <h1 className="mt-3 font-display text-4xl font-semibold text-[var(--navy-dark)]">
                Kanban Studio
              </h1>
              <p className="mt-3 max-w-xl text-sm leading-6 text-[var(--gray-text)]">
                Keep momentum visible. Rename columns, drag cards between stages,
                and capture quick notes without getting buried in settings.
              </p>
            </div>
            <div className="flex items-center gap-3">
              <button
                type="button"
                aria-label="Open AI chat"
                onClick={() => setIsChatOpen((prev) => !prev)}
                className="rounded-2xl border border-[var(--stroke)] bg-[var(--surface)] px-4 py-3 text-sm font-semibold text-[var(--navy-dark)] transition hover:bg-white"
              >
                {isChatOpen ? "Close chat" : "Open AI chat"}
              </button>
              <div className="rounded-2xl border border-[var(--stroke)] bg-[var(--surface)] px-5 py-4">
                <p className="text-xs font-semibold uppercase tracking-[0.25em] text-[var(--gray-text)]">
                  Focus
                </p>
                <p className="mt-2 text-lg font-semibold text-[var(--primary-blue)]">
                  One board. Five columns. Zero clutter.
                </p>
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            {board.columns.map((column) => (
              <div
                key={column.id}
                className="flex items-center gap-2 rounded-full border border-[var(--stroke)] px-4 py-2 text-xs font-semibold uppercase tracking-[0.2em] text-[var(--navy-dark)]"
              >
                <span className="h-2 w-2 rounded-full bg-[var(--accent-yellow)]" />
                {column.title}
              </div>
            ))}
          </div>
        </header>

        {error ? (
          <p className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
          </p>
        ) : null}

        <div className="flex gap-6">
          <div className="flex-1">
            <DndContext
              sensors={sensors}
              collisionDetection={closestCorners}
              onDragStart={handleDragStart}
              onDragEnd={handleDragEnd}
            >
              <section className="grid gap-6 lg:grid-cols-5">
                {board.columns.map((column) => (
                  <KanbanColumn
                    key={column.id}
                    column={column}
                    cards={column.cardIds.map((cardId) => board.cards[cardId])}
                    onRename={handleRenameColumn}
                    onAddCard={handleAddCard}
                    onDeleteCard={handleDeleteCard}
                  />
                ))}
              </section>
              <DragOverlay>
                {activeCard ? (
                  <div className="w-[260px]">
                    <KanbanCardPreview card={activeCard} />
                  </div>
                ) : null}
              </DragOverlay>
            </DndContext>
          </div>

          {isChatOpen ? (
            <aside className="w-full max-w-sm rounded-[24px] border border-[var(--stroke)] bg-white p-5 shadow-[var(--shadow)]">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold uppercase tracking-[0.2em] text-[var(--navy-dark)]">
                  AI chat
                </h2>
                <button
                  type="button"
                  aria-label="Close AI chat"
                  onClick={() => setIsChatOpen(false)}
                  className="text-sm font-semibold text-[var(--primary-blue)]"
                >
                  Close
                </button>
              </div>

              <div className="mt-4 flex h-[420px] flex-col gap-3 overflow-y-auto rounded-2xl bg-[var(--surface)] p-3">
                {chatMessages.length === 0 ? (
                  <p className="text-sm text-[var(--gray-text)]">
                    Ask the AI to update or summarize your board.
                  </p>
                ) : (
                  chatMessages.map((message, index) => (
                    <div
                      key={`${message.role}-${index}`}
                      className={`max-w-[90%] rounded-2xl px-3 py-2 text-sm ${
                        message.role === "user"
                          ? "ml-auto bg-[var(--primary-blue)] text-white"
                          : "bg-white text-[var(--navy-dark)]"
                      }`}
                    >
                      {message.content}
                    </div>
                  ))
                )}
              </div>

              {chatError ? (
                <p className="mt-3 text-sm text-red-600">{chatError}</p>
              ) : null}

              <div className="mt-3 flex gap-2">
                <input
                  type="text"
                  value={chatInput}
                  onChange={(event) => setChatInput(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      void sendChatPrompt();
                    }
                  }}
                  placeholder="Ask the AI"
                  className="flex-1 rounded-xl border border-[var(--stroke)] px-3 py-2 text-sm outline-none focus:border-[var(--primary-blue)]"
                />
                <button
                  type="button"
                  onClick={() => void sendChatPrompt()}
                  disabled={isChatLoading}
                  className="rounded-xl bg-[var(--purple-secondary)] px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
                >
                  {isChatLoading ? "Sending..." : "Send"}
                </button>
              </div>
            </aside>
          ) : null}
        </div>
      </main>
    </div>
  );
};
