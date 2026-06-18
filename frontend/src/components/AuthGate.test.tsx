import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AuthGate } from "@/components/AuthGate";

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

describe("AuthGate", () => {
  it("shows the login form before authentication", () => {
    render(<AuthGate />);

    expect(screen.getByRole("heading", { name: /sign in/i })).toBeInTheDocument();
    expect(screen.getByLabelText(/username/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/password/i)).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /kanban studio/i })).not.toBeInTheDocument();
  });

  it("shows an error for invalid credentials", async () => {
    const user = userEvent.setup();
    render(<AuthGate />);

    await user.type(screen.getByLabelText(/username/i), "wrong");
    await user.type(screen.getByLabelText(/password/i), "wrong");
    await user.click(screen.getByRole("button", { name: /sign in/i }));

    expect(screen.getByText(/invalid username or password/i)).toBeInTheDocument();
  });

  it("allows a valid login and logout flow", async () => {
    const user = userEvent.setup();
    render(<AuthGate />);

    await user.type(screen.getByLabelText(/username/i), "user");
    await user.type(screen.getByLabelText(/password/i), "password");
    await user.click(screen.getByRole("button", { name: /sign in/i }));

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /log out/i })).toBeInTheDocument();
      expect(screen.getAllByTestId(/column-/i)).toHaveLength(5);
    });

    await user.click(screen.getByRole("button", { name: /log out/i }));

    expect(screen.getByRole("heading", { name: /sign in/i })).toBeInTheDocument();
  });
});
