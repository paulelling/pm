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
import { createId, initialData, moveCard, type BoardData, type Card } from "@/lib/kanban";
import { getBoard, saveBoard, chatWithAI, applyAIUpdates, type AuthUser, type BoardDetail } from "@/lib/api";

type Props = {
  token: string;
  user: AuthUser;
  boardId: string;
  onBack: () => void;
  onLogout: () => void;
};

const boardToPayload = (board: BoardData) => ({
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
        due_date: card.due_date ?? null,
        priority: card.priority ?? null,
        labels: card.labels ?? [],
        position: index,
      };
    })
  ),
});

const payloadToBoard = (payload: { board: BoardDetail }): BoardData => {
  const cards = Object.fromEntries(
    payload.board.cards.map((card) => [
      card.id,
      {
        id: card.id,
        title: card.title,
        details: card.details,
        due_date: card.due_date ?? null,
        priority: card.priority ?? null,
        labels: card.labels ?? [],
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

export const KanbanBoard = ({ token, user, boardId, onBack, onLogout }: Props) => {
  const [board, setBoard] = useState<BoardData | null>(null);
  const [boardTitle, setBoardTitle] = useState("");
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
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } })
  );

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
          const response = await saveBoard(token, boardId, boardToPayload(boardToSave));
          if (response.status !== "ok") {
            setError("Unable to save board updates.");
          }
        } catch {
          setError("Unable to save board updates.");
        }
      }, 300);
    },
    [token, boardId]
  );

  const loadBoard = useCallback(async () => {
    setIsLoading(true);
    setError("");
    try {
      const data = await getBoard(token, boardId);
      setBoardTitle(data.board.title);

      if (data.board.columns.length === 0) {
        const fallback = initialData;
        persistBoard(fallback);
        setBoard(fallback);
        return;
      }

      setBoard(payloadToBoard(data));
    } catch {
      setError("Unable to load board.");
    } finally {
      setIsLoading(false);
    }
  }, [token, boardId, persistBoard]);

  useEffect(() => {
    void loadBoard();
  }, [loadBoard]);

  const handleDragStart = (event: DragStartEvent) => {
    setActiveCardId(event.active.id as string);
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    setActiveCardId(null);

    if (!over || active.id === over.id || !board) return;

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
      columns: board.columns.map((col) =>
        col.id === columnId ? { ...col, title } : col
      ),
    };
    setBoard(nextBoard);
    persistBoard(nextBoard);
  };

  const handleAddCard = (columnId: string, title: string, details: string) => {
    if (!board) return;
    const id = createId("card");
    const newCard: Card = { id, title, details: details || "No details yet.", due_date: null, priority: null, labels: [] };
    const nextBoard = {
      ...board,
      cards: { ...board.cards, [id]: newCard },
      columns: board.columns.map((col) =>
        col.id === columnId ? { ...col, cardIds: [...col.cardIds, id] } : col
      ),
    };
    setBoard(nextBoard);
    persistBoard(nextBoard);
  };

  const handleDeleteCard = (columnId: string, cardId: string) => {
    if (!board) return;
    const nextBoard = {
      ...board,
      cards: Object.fromEntries(Object.entries(board.cards).filter(([id]) => id !== cardId)),
      columns: board.columns.map((col) =>
        col.id === columnId
          ? { ...col, cardIds: col.cardIds.filter((id) => id !== cardId) }
          : col
      ),
    };
    setBoard(nextBoard);
    persistBoard(nextBoard);
  };

  const handleUpdateCard = (cardId: string, updates: Partial<Card>) => {
    if (!board) return;
    const nextBoard = {
      ...board,
      cards: {
        ...board.cards,
        [cardId]: { ...board.cards[cardId], ...updates },
      },
    };
    setBoard(nextBoard);
    persistBoard(nextBoard);
  };

  const sendChatPrompt = async () => {
    if (!chatInput.trim() || isChatLoading || !board) return;

    const prompt = chatInput.trim();
    setChatInput("");
    setChatError("");
    setIsChatLoading(true);

    if (persistTimerRef.current !== null) {
      clearTimeout(persistTimerRef.current);
      persistTimerRef.current = null;
    }

    const messagesBeforeRequest = chatMessages;
    const nextMessages = [...chatMessages, { role: "user" as const, content: prompt }];
    setChatMessages(nextMessages);

    try {
      const data = await chatWithAI(token, boardId, prompt, nextMessages);
      const assistantMessage = data.message || "No response returned.";
      setChatMessages((prev) => [...prev, { role: "assistant", content: assistantMessage }]);

      if (data.updates) {
        await applyAIUpdates(token, boardId, assistantMessage, data.updates);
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

      <header className="relative border-b border-[var(--stroke)] bg-white px-6 py-3">
        <div className="mx-auto flex max-w-[1600px] items-center gap-4">
          <button
            type="button"
            onClick={onBack}
            className="flex items-center gap-1.5 text-sm text-[var(--gray-text)] transition hover:text-[var(--navy-dark)]"
            aria-label="Back to boards"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <polyline points="15 18 9 12 15 6" />
            </svg>
            Boards
          </button>
          <div className="h-4 w-px bg-[var(--stroke)]" />
          <span className="font-display font-semibold text-[var(--navy-dark)]">{boardTitle}</span>
          <div className="ml-auto flex items-center gap-3">
            <span className="text-sm text-[var(--gray-text)]">{user.username}</span>
            <button
              type="button"
              onClick={onLogout}
              className="rounded-xl border border-[var(--stroke)] px-4 py-1.5 text-sm font-semibold text-[var(--navy-dark)] transition hover:bg-[var(--surface)]"
            >
              Log out
            </button>
          </div>
        </div>
      </header>

      <main className="relative mx-auto flex min-h-[calc(100vh-57px)] max-w-[1600px] flex-col gap-4 px-6 pb-8 pt-4">
        <div className="flex items-center justify-between">
          <p className="text-sm font-semibold text-[var(--navy-dark)]">
            {board.columns.length} columns &middot; {Object.keys(board.cards).length} cards
          </p>
          <button
            type="button"
            aria-label="Open AI chat"
            onClick={() => setIsChatOpen((prev) => !prev)}
            className="flex items-center gap-2 rounded-xl border border-[var(--stroke)] bg-white px-4 py-2 text-sm font-semibold text-[var(--navy-dark)] transition hover:bg-[var(--surface)]"
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
            </svg>
            {isChatOpen ? "Close chat" : "AI chat"}
          </button>
        </div>

        {error ? (
          <p className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
          </p>
        ) : null}

        <div className="flex flex-1 gap-5">
          <div className="min-w-0 flex-1 overflow-x-auto">
            <DndContext
              sensors={sensors}
              collisionDetection={closestCorners}
              onDragStart={handleDragStart}
              onDragEnd={handleDragEnd}
            >
              <section className="flex h-full gap-4 pb-2">
                {board.columns.map((column) => (
                  <KanbanColumn
                    key={column.id}
                    column={column}
                    cards={column.cardIds.map((cardId) => board.cards[cardId])}
                    onRename={handleRenameColumn}
                    onAddCard={handleAddCard}
                    onDeleteCard={handleDeleteCard}
                    onUpdateCard={handleUpdateCard}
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
            <aside className="w-80 shrink-0 rounded-[24px] border border-[var(--stroke)] bg-white p-5 shadow-[var(--shadow)]">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold uppercase tracking-[0.2em] text-[var(--navy-dark)]">
                  AI chat
                </h2>
                <button
                  type="button"
                  aria-label="Close AI chat"
                  onClick={() => setIsChatOpen(false)}
                  className="flex h-7 w-7 items-center justify-center rounded-full text-[var(--gray-text)] transition hover:bg-[var(--surface)] hover:text-[var(--navy-dark)]"
                >
                  <svg width="12" height="12" viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                    <path d="M1 1l8 8M9 1L1 9" />
                  </svg>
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
                  onChange={(e) => setChatInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") void sendChatPrompt();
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
                  {isChatLoading ? "..." : "Send"}
                </button>
              </div>
            </aside>
          ) : null}
        </div>
      </main>
    </div>
  );
};
