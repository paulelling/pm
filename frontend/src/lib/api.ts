const BASE = "";

async function request<T>(
  method: string,
  path: string,
  token?: string,
  body?: unknown,
): Promise<T> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: res.statusText }));
    throw new ApiError(res.status, err.detail ?? "Request failed");
  }
  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

// ── Auth ──────────────────────────────────────────────────────────────────────

export type AuthUser = { id: string; username: string };
export type AuthResponse = { token: string; user: AuthUser };

export const register = (username: string, password: string) =>
  request<AuthResponse>("POST", "/api/auth/register", undefined, { username, password });

export const login = (username: string, password: string) =>
  request<AuthResponse>("POST", "/api/auth/login", undefined, { username, password });

export const getMe = (token: string) =>
  request<AuthUser & { created_at: string }>("GET", "/api/auth/me", token);

// ── Boards ────────────────────────────────────────────────────────────────────

export type BoardSummary = {
  id: string;
  title: string;
  description: string;
  created_at: string;
  card_count: number;
};

export type BoardColumn = { id: string; title: string; position: number };

export type BoardCard = {
  id: string;
  column_id: string;
  title: string;
  details: string;
  position: number;
  due_date: string | null;
  priority: "low" | "medium" | "high" | null;
  labels: string[];
};

export type BoardDetail = {
  id: string;
  title: string;
  description: string;
  created_at: string;
  columns: BoardColumn[];
  cards: BoardCard[];
};

export const listBoards = (token: string) =>
  request<{ boards: BoardSummary[] }>("GET", "/api/boards", token);

export const createBoard = (token: string, title: string, description = "") =>
  request<{ id: string; title: string; description: string }>("POST", "/api/boards", token, {
    title,
    description,
  });

export const getBoard = (token: string, boardId: string) =>
  request<{ board: BoardDetail }>("GET", `/api/boards/${boardId}`, token);

export const saveBoard = (token: string, boardId: string, data: unknown) =>
  request<{ status: string }>("PUT", `/api/boards/${boardId}`, token, data);

export const updateBoard = (token: string, boardId: string, data: { title?: string; description?: string }) =>
  request<{ status: string }>("PATCH", `/api/boards/${boardId}`, token, data);

export const deleteBoard = (token: string, boardId: string) =>
  request<undefined>("DELETE", `/api/boards/${boardId}`, token);

// ── AI ────────────────────────────────────────────────────────────────────────

export const chatWithAI = (
  token: string,
  boardId: string,
  prompt: string,
  history: Array<{ role: "user" | "assistant"; content: string }>,
) =>
  request<{ message: string; updates: unknown | null }>("POST", `/api/ai/boards/${boardId}/chat`, token, {
    prompt,
    history,
  });

export const applyAIUpdates = (
  token: string,
  boardId: string,
  message: string,
  updates: unknown,
) =>
  request<{ message: string; updated: boolean }>("POST", `/api/ai/boards/${boardId}/apply`, token, {
    message,
    updates,
  });
