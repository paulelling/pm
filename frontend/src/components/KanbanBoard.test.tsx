import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { KanbanBoard } from "@/components/KanbanBoard";

const mockFetch = vi.fn();

const TEST_USER = { id: "user-1", username: "alice" };
const TEST_TOKEN = "test-jwt-token";
const TEST_BOARD_ID = "board-1";

const boardPayload = {
  board: {
    id: TEST_BOARD_ID,
    title: "My Board",
    description: "",
    created_at: "2025-01-01T00:00:00",
    columns: [
      { id: "col-backlog", title: "Backlog", position: 0 },
      { id: "col-progress", title: "In Progress", position: 1 },
      { id: "col-review", title: "Review", position: 2 },
      { id: "col-done", title: "Done", position: 3 },
    ],
    cards: [
      {
        id: "card-1",
        column_id: "col-backlog",
        title: "Align roadmap themes",
        details: "Draft quarterly themes.",
        position: 0,
        due_date: null,
        priority: null,
        labels: [],
      },
    ],
  },
};

const noop = () => {};

beforeEach(() => {
  mockFetch.mockReset();
  vi.stubGlobal("fetch", mockFetch);

  mockFetch.mockResolvedValue({
    ok: true,
    status: 200,
    json: async () => boardPayload,
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const getFirstColumn = () => screen.getAllByTestId(/column-/i)[0];

describe("KanbanBoard", () => {
  it("loads board data from the API", async () => {
    render(
      <KanbanBoard
        token={TEST_TOKEN}
        user={TEST_USER}
        boardId={TEST_BOARD_ID}
        onBack={noop}
        onLogout={noop}
      />
    );

    await waitFor(() => {
      expect(screen.getAllByTestId(/column-/i)).toHaveLength(4);
    });
  });

  it("displays the board title in the header", async () => {
    render(
      <KanbanBoard
        token={TEST_TOKEN}
        user={TEST_USER}
        boardId={TEST_BOARD_ID}
        onBack={noop}
        onLogout={noop}
      />
    );

    await waitFor(() => {
      expect(screen.getByText("My Board")).toBeInTheDocument();
    });
  });

  it("saves a renamed column back to the backend", async () => {
    render(
      <KanbanBoard
        token={TEST_TOKEN}
        user={TEST_USER}
        boardId={TEST_BOARD_ID}
        onBack={noop}
        onLogout={noop}
      />
    );

    await waitFor(() => {
      expect(screen.getAllByTestId(/column-/i)).toHaveLength(4);
    });

    const column = getFirstColumn();
    const input = within(column).getByLabelText("Column title");

    await userEvent.clear(input);
    await userEvent.type(input, "New Name");

    await waitFor(
      () => {
        expect(mockFetch).toHaveBeenCalledWith(
          `/api/boards/${TEST_BOARD_ID}`,
          expect.objectContaining({ method: "PUT" })
        );
      },
      { timeout: 1000 }
    );
  });

  it("sends prompts to the AI chat and shows the response", async () => {
    mockFetch
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => boardPayload,
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          message: "I updated the board.",
          updates: { cards: [{ id: "card-1", title: "Updated by AI" }] },
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ message: "I updated the board.", updated: true }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => boardPayload,
      });

    render(
      <KanbanBoard
        token={TEST_TOKEN}
        user={TEST_USER}
        boardId={TEST_BOARD_ID}
        onBack={noop}
        onLogout={noop}
      />
    );

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /open ai chat/i })).toBeVisible();
    });

    await userEvent.click(screen.getByRole("button", { name: /open ai chat/i }));

    const input = screen.getByPlaceholderText(/ask the ai/i);
    await userEvent.type(input, "Rename the roadmap card");
    await userEvent.click(screen.getByRole("button", { name: /send/i }));

    await waitFor(() => {
      expect(screen.getByText(/i updated the board/i)).toBeInTheDocument();
    });
  });

  it("shows a message when loading fails", async () => {
    mockFetch.mockRejectedValueOnce(new Error("network down"));

    render(
      <KanbanBoard
        token={TEST_TOKEN}
        user={TEST_USER}
        boardId={TEST_BOARD_ID}
        onBack={noop}
        onLogout={noop}
      />
    );

    await waitFor(() => {
      expect(screen.getByText(/unable to load board/i)).toBeInTheDocument();
    });
  });

  it("calls onBack when the back button is clicked", async () => {
    const onBack = vi.fn();
    render(
      <KanbanBoard
        token={TEST_TOKEN}
        user={TEST_USER}
        boardId={TEST_BOARD_ID}
        onBack={onBack}
        onLogout={noop}
      />
    );

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /back to boards/i })).toBeInTheDocument();
    });

    await userEvent.click(screen.getByRole("button", { name: /back to boards/i }));
    expect(onBack).toHaveBeenCalledOnce();
  });

  it("displays username in the header", async () => {
    render(
      <KanbanBoard
        token={TEST_TOKEN}
        user={TEST_USER}
        boardId={TEST_BOARD_ID}
        onBack={noop}
        onLogout={noop}
      />
    );

    await waitFor(() => {
      expect(screen.getByText("alice")).toBeInTheDocument();
    });
  });
});
