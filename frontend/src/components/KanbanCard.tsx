"use client";

import { useState } from "react";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import clsx from "clsx";
import type { Card, Priority } from "@/lib/kanban";
import { PRIORITY_COLORS, PRIORITY_LABELS } from "@/lib/kanban";

type KanbanCardProps = {
  card: Card;
  onDelete: (cardId: string) => void;
  onUpdate: (updates: Partial<Card>) => void;
};

const PRIORITIES: Priority[] = ["low", "medium", "high"];

const DueDateBadge = ({
  value,
  onChange,
}: {
  value: string | null;
  onChange: (v: string | null) => void;
}) => {
  const [editing, setEditing] = useState(false);
  const isOverdue = value && new Date(value) < new Date(new Date().toDateString());

  if (editing) {
    return (
      <div className="flex items-center gap-1" onPointerDown={(e) => e.stopPropagation()}>
        <input
          type="date"
          defaultValue={value ?? ""}
          autoFocus
          onBlur={(e) => {
            onChange(e.target.value || null);
            setEditing(false);
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape") setEditing(false);
          }}
          className="rounded border border-[var(--stroke)] px-1 py-0.5 text-xs outline-none focus:border-[var(--primary-blue)]"
        />
        {value && (
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => {
              onChange(null);
              setEditing(false);
            }}
            className="text-[var(--gray-text)] hover:text-red-500"
            aria-label="Clear date"
          >
            <svg
              width="10"
              height="10"
              viewBox="0 0 10 10"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
            >
              <path d="M1 1l8 8M9 1L1 9" />
            </svg>
          </button>
        )}
      </div>
    );
  }

  return (
    <button
      type="button"
      onPointerDown={(e) => e.stopPropagation()}
      onClick={() => setEditing(true)}
      className={clsx(
        "flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium transition",
        value
          ? isOverdue
            ? "bg-red-50 text-red-600"
            : "bg-blue-50 text-blue-600"
          : "bg-[var(--surface)] text-[var(--gray-text)] hover:bg-[var(--stroke)]"
      )}
      aria-label={value ? `Due ${value}` : "Set due date"}
    >
      <svg
        width="10"
        height="10"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      >
        <rect x="3" y="4" width="18" height="18" rx="2" />
        <line x1="16" y1="2" x2="16" y2="6" />
        <line x1="8" y1="2" x2="8" y2="6" />
        <line x1="3" y1="10" x2="21" y2="10" />
      </svg>
      {value ? value : "Due date"}
    </button>
  );
};

const PriorityBadge = ({
  value,
  onChange,
}: {
  value: Priority | null;
  onChange: (v: Priority | null) => void;
}) => {
  const [open, setOpen] = useState(false);

  return (
    <div className="relative" onPointerDown={(e) => e.stopPropagation()}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className={clsx(
          "flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium transition",
          value
            ? PRIORITY_COLORS[value]
            : "bg-[var(--surface)] text-[var(--gray-text)] hover:bg-[var(--stroke)]"
        )}
        aria-label={value ? `Priority: ${PRIORITY_LABELS[value]}` : "Set priority"}
      >
        <svg width="8" height="8" viewBox="0 0 8 8" fill="currentColor">
          <circle cx="4" cy="4" r="4" />
        </svg>
        {value ? PRIORITY_LABELS[value] : "Priority"}
      </button>
      {open && (
        <div className="absolute left-0 top-7 z-20 w-28 rounded-2xl border border-[var(--stroke)] bg-white p-1 shadow-lg">
          {value && (
            <button
              type="button"
              onClick={() => {
                onChange(null);
                setOpen(false);
              }}
              className="w-full rounded-xl px-3 py-1.5 text-left text-xs text-[var(--gray-text)] hover:bg-[var(--surface)]"
            >
              Clear
            </button>
          )}
          {PRIORITIES.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => {
                onChange(p);
                setOpen(false);
              }}
              className={clsx(
                "flex w-full items-center gap-2 rounded-xl px-3 py-1.5 text-left text-xs font-medium hover:bg-[var(--surface)]",
                PRIORITY_COLORS[p]
              )}
            >
              <svg width="6" height="6" viewBox="0 0 6 6" fill="currentColor">
                <circle cx="3" cy="3" r="3" />
              </svg>
              {PRIORITY_LABELS[p]}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

const LabelBadge = ({
  labels,
  onChange,
}: {
  labels: string[];
  onChange: (v: string[]) => void;
}) => {
  const [editing, setEditing] = useState(false);
  const [input, setInput] = useState("");

  const addLabel = () => {
    const label = input.trim();
    if (label && !labels.includes(label)) {
      onChange([...labels, label]);
    }
    setInput("");
  };

  if (editing) {
    return (
      <div
        className="flex flex-wrap items-center gap-1"
        onPointerDown={(e) => e.stopPropagation()}
      >
        {labels.map((label) => (
          <span
            key={label}
            className="flex items-center gap-1 rounded-full bg-[var(--surface)] px-2 py-0.5 text-xs text-[var(--navy-dark)]"
          >
            {label}
            <button
              type="button"
              onClick={() => onChange(labels.filter((l) => l !== label))}
              className="text-[var(--gray-text)] hover:text-red-500"
              aria-label={`Remove ${label}`}
            >
              <svg
                width="8"
                height="8"
                viewBox="0 0 10 10"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
              >
                <path d="M1 1l8 8M9 1L1 9" />
              </svg>
            </button>
          </span>
        ))}
        <input
          autoFocus
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              addLabel();
            }
            if (e.key === "Escape") setEditing(false);
          }}
          onBlur={() => {
            addLabel();
            setEditing(false);
          }}
          placeholder="Add label…"
          className="w-20 rounded border border-[var(--stroke)] px-1 py-0.5 text-xs outline-none focus:border-[var(--primary-blue)]"
        />
      </div>
    );
  }

  return (
    <div
      className="flex cursor-pointer flex-wrap items-center gap-1"
      onPointerDown={(e) => e.stopPropagation()}
      onClick={() => setEditing(true)}
    >
      {labels.map((label) => (
        <span
          key={label}
          className="rounded-full bg-[var(--surface)] px-2 py-0.5 text-xs text-[var(--navy-dark)]"
        >
          {label}
        </span>
      ))}
      {labels.length === 0 && (
        <button
          type="button"
          className="rounded-full bg-[var(--surface)] px-2 py-0.5 text-xs text-[var(--gray-text)] hover:bg-[var(--stroke)]"
        >
          + Label
        </button>
      )}
    </div>
  );
};

export const KanbanCard = ({ card, onDelete, onUpdate }: KanbanCardProps) => {
  const { setNodeRef, attributes, listeners, transform, transition, isDragging } =
    useSortable({ id: card.id });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  return (
    <article
      ref={setNodeRef}
      style={style}
      className={clsx(
        "group relative rounded-2xl border border-transparent bg-white px-4 py-4 shadow-[0_12px_24px_rgba(3,33,71,0.08)]",
        "transition-all duration-150",
        isDragging && "opacity-60 shadow-[0_18px_32px_rgba(3,33,71,0.16)]"
      )}
      {...attributes}
      {...listeners}
      data-testid={`card-${card.id}`}
    >
      <button
        type="button"
        onClick={() => onDelete(card.id)}
        onPointerDown={(e) => e.stopPropagation()}
        className="absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded-full text-[var(--gray-text)] opacity-0 transition-all hover:bg-red-50 hover:text-red-500 group-hover:opacity-100"
        aria-label={`Delete ${card.title}`}
      >
        <svg
          width="10"
          height="10"
          viewBox="0 0 10 10"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
        >
          <path d="M1 1l8 8M9 1L1 9" />
        </svg>
      </button>

      <h4 className="pr-5 font-display text-base font-semibold text-[var(--navy-dark)]">
        {card.title}
      </h4>
      {card.details && (
        <p className="mt-1.5 text-sm leading-5 text-[var(--gray-text)]">{card.details}</p>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        <DueDateBadge value={card.due_date} onChange={(v) => onUpdate({ due_date: v })} />
        <PriorityBadge value={card.priority} onChange={(v) => onUpdate({ priority: v })} />
      </div>

      <div className="mt-2">
        <LabelBadge labels={card.labels} onChange={(v) => onUpdate({ labels: v })} />
      </div>
    </article>
  );
};
