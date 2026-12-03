import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider, useAuth } from "@/components/auth/auth-provider";

vi.mock("next/navigation", () => ({
  usePathname: () => "/dashboard",
}));

function response(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function AuthProbe() {
  const { user, accessToken, isLoading, signOut } = useAuth();
  return (
    <section>
      <output aria-label="Auth loading">{String(isLoading)}</output>
      <output aria-label="Authenticated email">{user?.email ?? "signed-out"}</output>
      <output aria-label="Access token">{accessToken ?? "no-token"}</output>
      <button type="button" onClick={() => void signOut()}>Sign out</button>
    </section>
  );
}

describe("AuthProvider session lifecycle", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });

  it("restores a valid HttpOnly-cookie session and validates its identity with /me", async () => {
    const session = {
      accessToken: "restored-access-token",
      tokenType: "Bearer",
      expiresInSeconds: 900,
      userId: "user-restore-1",
      email: "restored@example.test",
    };
    fetchMock
      .mockResolvedValueOnce(response({ token: "csrf", headerName: "X-XSRF-TOKEN" }))
      .mockResolvedValueOnce(response(session))
      .mockResolvedValueOnce(response({ userId: "user-restore-1" }));

    render(<AuthProvider><AuthProbe /></AuthProvider>);

    expect(await screen.findByLabelText("Authenticated email")).toHaveTextContent("restored@example.test");
    expect(screen.getByLabelText("Access token")).toHaveTextContent("restored-access-token");
    expect(screen.getByLabelText("Auth loading")).toHaveTextContent("false");
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(fetchMock.mock.calls[2][0]).toBe("/api/v1/auth/me");
  });

  it("fails closed when the refresh cookie is absent or rejected", async () => {
    fetchMock
      .mockResolvedValueOnce(response({ token: "csrf", headerName: "X-XSRF-TOKEN" }))
      .mockResolvedValueOnce(response({ detail: "No active session" }, 401));

    render(<AuthProvider><AuthProbe /></AuthProvider>);

    await waitFor(() => expect(screen.getByLabelText("Auth loading")).toHaveTextContent("false"));
    expect(screen.getByLabelText("Authenticated email")).toHaveTextContent("signed-out");
    expect(screen.getByLabelText("Access token")).toHaveTextContent("no-token");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("clears in-memory authentication after a successful server logout", async () => {
    const user = userEvent.setup();
    const session = {
      accessToken: "restored-access-token",
      tokenType: "Bearer",
      expiresInSeconds: 900,
      userId: "user-logout-1",
      email: "logout@example.test",
    };
    fetchMock
      .mockResolvedValueOnce(response({ token: "csrf", headerName: "X-XSRF-TOKEN" }))
      .mockResolvedValueOnce(response(session))
      .mockResolvedValueOnce(response({ userId: "user-logout-1" }))
      .mockResolvedValueOnce(response({ token: "csrf", headerName: "X-XSRF-TOKEN" }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));

    render(<AuthProvider><AuthProbe /></AuthProvider>);
    expect(await screen.findByText("logout@example.test")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Sign out" }));

    await waitFor(() => expect(screen.getByLabelText("Authenticated email")).toHaveTextContent("signed-out"));
    expect(screen.getByLabelText("Access token")).toHaveTextContent("no-token");
  });
});
