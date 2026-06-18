import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { KanbanBoard } from "@/components/KanbanBoard";

const mockFetch = vi.fn();

const boardPayload = {
  board: {
    id: "board-1",
    title: "Project Board",
    columns: [
      { id: "col-backlog", title: "Backlog", position: 0 },
      { id: "col-discovery", title: "Discovery", position: 1 },
      { id: "col-progress", title: "In Progress", position: 2 },
      { id: "col-review", title: "Review", position: 3 },
      { id: "col-done", title: "Done", position: 4 },
    ],
    cards: [
      {
        id: "card-1",
        column_id: "col-backlog",
        title: "Align roadmap themes",
        details: "Draft quarterly themes.",
        position: 0,
      },
    ],
  },
};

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
    render(<KanbanBoard userId="user" authToken="dXNlcjpwYXNzd29yZA==" />);

    await waitFor(() => {
      expect(screen.getAllByTestId(/column-/i)).toHaveLength(5);
    });
  });

  it("saves a renamed column back to the backend", async () => {
    render(<KanbanBoard userId="user" authToken="dXNlcjpwYXNzd29yZA==" />);

    await waitFor(() => {
      expect(screen.getAllByTestId(/column-/i)).toHaveLength(5);
    });

    const column = getFirstColumn();
    const input = within(column).getByLabelText("Column title");

    await userEvent.clear(input);
    await userEvent.type(input, "New Name");

    await waitFor(
      () => {
        expect(mockFetch).toHaveBeenCalledWith(
          "/api/boards/user",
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
          updates: {
            cards: [
              {
                id: "card-1",
                title: "Updated by AI",
              },
            ],
          },
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ status: "ok" }),
      });

    render(<KanbanBoard userId="user" authToken="dXNlcjpwYXNzd29yZA==" />);

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /open ai chat/i })).toBeVisible();
    });

    await userEvent.click(screen.getByRole("button", { name: /open ai chat/i }));

    const input = screen.getByPlaceholderText(/ask the ai/i);
    await userEvent.type(input, "Rename the roadmap card");
    await userEvent.click(screen.getByRole("button", { name: /send/i }));

    await waitFor(() => {
      expect(
        screen.getByText(/i updated the board/i)
      ).toBeInTheDocument();
    });
  });

  it("shows a message when loading fails", async () => {
    mockFetch.mockRejectedValueOnce(new Error("network down"));

    render(<KanbanBoard userId="user" authToken="dXNlcjpwYXNzd29yZA==" />);

    await waitFor(() => {
      expect(screen.getByText(/unable to load board/i)).toBeInTheDocument();
    });
  });
});
