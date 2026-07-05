import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AuthGate } from "@/components/AuthGate";

const mockFetch = vi.fn();

const loginResponse = {
  token: "test-jwt-token",
  user: { id: "user-1", username: "alice" },
};

const boardListResponse = {
  boards: [
    {
      id: "board-1",
      title: "My Board",
      description: "",
      created_at: "2025-01-01T00:00:00",
      card_count: 3,
    },
  ],
};

beforeEach(() => {
  mockFetch.mockReset();
  vi.stubGlobal("fetch", mockFetch);
  localStorage.clear();
});

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe("AuthGate", () => {
  it("shows the login form by default", () => {
    render(<AuthGate />);

    expect(screen.getByRole("heading", { name: /sign in/i })).toBeInTheDocument();
    expect(screen.getByLabelText(/username/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/^password/i)).toBeInTheDocument();
  });

  it("shows the register form when toggled", async () => {
    const user = userEvent.setup();
    render(<AuthGate />);

    await user.click(screen.getByRole("button", { name: /create one/i }));

    expect(screen.getByRole("heading", { name: /create account/i })).toBeInTheDocument();
    expect(screen.getByLabelText(/confirm password/i)).toBeInTheDocument();
  });

  it("switches back to login from register", async () => {
    const user = userEvent.setup();
    render(<AuthGate />);

    await user.click(screen.getByRole("button", { name: /create one/i }));
    await user.click(screen.getByRole("button", { name: /sign in/i }));

    expect(screen.getByRole("heading", { name: /sign in/i })).toBeInTheDocument();
  });

  it("shows an error when login API returns 401", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 401,
      json: async () => ({ detail: "Invalid username or password" }),
    });

    const user = userEvent.setup();
    render(<AuthGate />);

    await user.type(screen.getByLabelText(/username/i), "alice");
    await user.type(screen.getByLabelText(/^password/i), "wrongpass");
    await user.click(screen.getByRole("button", { name: /sign in/i }));

    await waitFor(() => {
      expect(screen.getByText(/invalid username or password/i)).toBeInTheDocument();
    });
  });

  it("shows an error when passwords do not match on register", async () => {
    const user = userEvent.setup();
    render(<AuthGate />);

    await user.click(screen.getByRole("button", { name: /create one/i }));
    await user.type(screen.getByLabelText(/username/i), "alice");
    await user.type(screen.getByLabelText(/^password/i), "secret123");
    await user.type(screen.getByLabelText(/confirm password/i), "different");
    await user.click(screen.getByRole("button", { name: /create account/i }));

    expect(screen.getByText(/passwords do not match/i)).toBeInTheDocument();
  });

  it("transitions to dashboard after successful login", async () => {
    mockFetch
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => loginResponse,
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => boardListResponse,
      });

    const user = userEvent.setup();
    render(<AuthGate />);

    await user.type(screen.getByLabelText(/username/i), "alice");
    await user.type(screen.getByLabelText(/^password/i), "secret123");
    await user.click(screen.getByRole("button", { name: /sign in/i }));

    await waitFor(() => {
      expect(screen.getByText(/my boards/i)).toBeInTheDocument();
    });
  });

  it("restores session from localStorage on mount", async () => {
    localStorage.setItem("pm_token", "existing-token");
    localStorage.setItem("pm_user", JSON.stringify({ id: "user-1", username: "alice" }));

    mockFetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => boardListResponse,
    });

    render(<AuthGate />);

    await waitFor(() => {
      expect(screen.getByText(/my boards/i)).toBeInTheDocument();
    });
  });

  it("logs out and returns to login screen", async () => {
    localStorage.setItem("pm_token", "existing-token");
    localStorage.setItem("pm_user", JSON.stringify({ id: "user-1", username: "alice" }));

    mockFetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => boardListResponse,
    });

    const user = userEvent.setup();
    render(<AuthGate />);

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /log out/i })).toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: /log out/i }));

    expect(screen.getByRole("heading", { name: /sign in/i })).toBeInTheDocument();
    expect(localStorage.getItem("pm_token")).toBeNull();
  });
});
