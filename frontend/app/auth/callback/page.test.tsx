import { render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import OAuthCallbackPage from "@/app/auth/callback/page";

const mocks = vi.hoisted(() => ({
  fetchWithCsrf: vi.fn(),
  completeLogin: vi.fn(),
  replace: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: mocks.replace }),
}));

vi.mock("@/components/auth/auth-provider", () => ({
  useAuth: () => ({ completeLogin: mocks.completeLogin }),
}));

vi.mock("@/lib/api", () => ({
  AUTH_API: { oauthExchange: "/api/v1/auth/oauth/exchange" },
  fetchWithCsrf: mocks.fetchWithCsrf,
}));

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("OAuthCallbackPage", () => {
  beforeEach(() => {
    mocks.fetchWithCsrf.mockReset();
    mocks.completeLogin.mockReset();
    mocks.replace.mockReset();
    mocks.completeLogin.mockResolvedValue(undefined);
    window.history.replaceState({}, "", "/auth/callback?code=one-time-oauth-code");
  });

  it("exchanges the one-time code, establishes auth state, and redirects only after completion", async () => {
    const session = {
      accessToken: "oauth-access-token",
      tokenType: "Bearer",
      expiresInSeconds: 900,
      userId: "oauth-user-1",
      email: "oauth@example.test",
    };
    mocks.fetchWithCsrf.mockResolvedValueOnce(jsonResponse(session));

    render(<OAuthCallbackPage />);

    await waitFor(() => expect(mocks.fetchWithCsrf).toHaveBeenCalledWith(
      "/api/v1/auth/oauth/exchange",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ code: "one-time-oauth-code" }),
      }),
    ));
    await waitFor(() => expect(mocks.completeLogin).toHaveBeenCalledWith(session));
    expect(mocks.replace).toHaveBeenCalledWith("/dashboard");
    expect(window.location.search).toBe("");
  });

  it("does not call the backend when Google returns without an authorization code", async () => {
    window.history.replaceState({}, "", "/auth/callback");
    render(<OAuthCallbackPage />);

    expect(await screen.findByText(
      "Google sign-in did not return an authorization code. Please try again.",
    )).toBeInTheDocument();
    expect(mocks.fetchWithCsrf).not.toHaveBeenCalled();
    expect(mocks.completeLogin).not.toHaveBeenCalled();
  });

  it("shows a rejected or replayed handoff error without creating a frontend session", async () => {
    mocks.fetchWithCsrf.mockResolvedValueOnce(jsonResponse({
      message: "OAuth handoff has already been consumed.",
    }, 401));

    render(<OAuthCallbackPage />);

    expect(await screen.findByText("OAuth handoff has already been consumed.")).toBeInTheDocument();
    expect(mocks.completeLogin).not.toHaveBeenCalled();
    expect(mocks.replace).not.toHaveBeenCalledWith("/dashboard");
  });

  it("rejects an incomplete backend login response", async () => {
    mocks.fetchWithCsrf.mockResolvedValueOnce(jsonResponse({
      accessToken: "token-without-user-identity",
      userId: "",
      email: "",
    }));

    render(<OAuthCallbackPage />);

    expect(await screen.findByText(
      "The backend returned an incomplete authentication response.",
    )).toBeInTheDocument();
    expect(mocks.completeLogin).not.toHaveBeenCalled();
  });
});
