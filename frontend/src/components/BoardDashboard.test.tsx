import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { BoardDashboard } from "@/components/BoardDashboard";

const mockFetch = vi.fn();

const TEST_USER = { id: "user-1", username: "alice" };
const TEST_TOKEN = "test-jwt-token";

const emptyBoardList = { boards: [] };

const boardList = {
  boards: [
    {
      id: "board-1",
      title: "Q1 Roadmap",
      description: "First quarter planning",
      created_at: "2025-01-15T00:00:00",
      card_count: 5,
    },
    {
      id: "board-2",
      title: "Design System",
      description: "",
      created_at: "2025-02-01T00:00:00",
      card_count: 2,
    },
  ],
};

const noop = () => {};

beforeEach(() => {
  mockFetch.mockReset();
  vi.stubGlobal("fetch", mockFetch);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("BoardDashboard", () => {
  it("shows empty state when no boards exist", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => emptyBoardList,
    });

    render(
      <BoardDashboard
        token={TEST_TOKEN}
        user={TEST_USER}
        onOpenBoard={noop}
        onLogout={noop}
      />
    );

    await waitFor(() => {
      expect(screen.getByText(/no boards yet/i)).toBeInTheDocument();
    });
  });

  it("lists boards from the API", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => boardList,
    });

    render(
      <BoardDashboard
        token={TEST_TOKEN}
        user={TEST_USER}
        onOpenBoard={noop}
        onLogout={noop}
      />
    );

    await waitFor(() => {
      expect(screen.getByText("Q1 Roadmap")).toBeInTheDocument();
      expect(screen.getByText("Design System")).toBeInTheDocument();
    });
  });

  it("shows board card count", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => boardList,
    });

    render(
      <BoardDashboard
        token={TEST_TOKEN}
        user={TEST_USER}
        onOpenBoard={noop}
        onLogout={noop}
      />
    );

    await waitFor(() => {
      expect(screen.getByText(/5 cards/i)).toBeInTheDocument();
    });
  });

  it("calls onOpenBoard when a board card is clicked", async () => {
    const onOpenBoard = vi.fn();
    mockFetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => boardList,
    });

    render(
      <BoardDashboard
        token={TEST_TOKEN}
        user={TEST_USER}
        onOpenBoard={onOpenBoard}
        onLogout={noop}
      />
    );

    await waitFor(() => {
      expect(screen.getByText("Q1 Roadmap")).toBeInTheDocument();
    });

    await userEvent.click(screen.getByText("Q1 Roadmap"));
    expect(onOpenBoard).toHaveBeenCalledWith("board-1");
  });

  it("opens create board modal and submits", async () => {
    const onOpenBoard = vi.fn();

    mockFetch
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => emptyBoardList,
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 201,
        json: async () => ({ id: "new-board", title: "Sprint 1", description: "" }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          boards: [
            { id: "new-board", title: "Sprint 1", description: "", created_at: "2025-01-01", card_count: 0 },
          ],
        }),
      });

    render(
      <BoardDashboard
        token={TEST_TOKEN}
        user={TEST_USER}
        onOpenBoard={onOpenBoard}
        onLogout={noop}
      />
    );

    await waitFor(() => {
      expect(screen.getByText(/no boards yet/i)).toBeInTheDocument();
    });

    await userEvent.click(screen.getByRole("button", { name: /new board/i }));
    await userEvent.type(screen.getByPlaceholderText(/e\.g\. q3 roadmap/i), "Sprint 1");
    const dialog = screen.getByRole("dialog", { name: /new board/i });
    await userEvent.click(within(dialog).getByRole("button", { name: /create board/i }));

    await waitFor(() => {
      expect(onOpenBoard).toHaveBeenCalledWith("new-board");
    });
  });

  it("shows the username in the header", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => emptyBoardList,
    });

    render(
      <BoardDashboard
        token={TEST_TOKEN}
        user={TEST_USER}
        onOpenBoard={noop}
        onLogout={noop}
      />
    );

    await waitFor(() => {
      expect(screen.getByText("alice")).toBeInTheDocument();
    });
  });

  it("calls onLogout when log out is clicked", async () => {
    const onLogout = vi.fn();
    mockFetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => emptyBoardList,
    });

    render(
      <BoardDashboard
        token={TEST_TOKEN}
        user={TEST_USER}
        onOpenBoard={noop}
        onLogout={onLogout}
      />
    );

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /log out/i })).toBeInTheDocument();
    });

    await userEvent.click(screen.getByRole("button", { name: /log out/i }));
    expect(onLogout).toHaveBeenCalledOnce();
  });
});
