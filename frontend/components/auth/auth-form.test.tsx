import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import AuthForm from "@/components/auth/auth-form";

const mocks = vi.hoisted(() => ({
  fetchWithCsrf: vi.fn(),
  completeLogin: vi.fn(),
  push: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mocks.push }),
}));

vi.mock("@/components/auth/auth-provider", () => ({
  useAuth: () => ({ completeLogin: mocks.completeLogin }),
}));

vi.mock("@/lib/api", () => ({
  OAUTH_BASE_URL: "http://localhost:8080",
  AUTH_API: {
    login: "/api/v1/auth/login",
    register: "/api/v1/auth/register",
  },
  fetchWithCsrf: mocks.fetchWithCsrf,
}));

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("AuthForm", () => {
  beforeEach(() => {
    mocks.fetchWithCsrf.mockReset();
    mocks.completeLogin.mockReset();
    mocks.push.mockReset();
    mocks.completeLogin.mockResolvedValue(undefined);
  });

  it("authenticates with the backend and hands the session to AuthProvider", async () => {
    const user = userEvent.setup();
    const session = {
      accessToken: "new-access-token",
      tokenType: "Bearer",
      expiresInSeconds: 900,
      userId: "auth-user-1",
      email: "customer@example.test",
    };
    mocks.fetchWithCsrf.mockResolvedValueOnce(jsonResponse(session));

    render(<AuthForm initialTab="signin" />);
    const form = within(screen.getByLabelText("Email", { selector: "#signin-email" }).closest("form")!);
    await user.type(form.getByLabelText("Email"), "customer@example.test");
    await user.type(form.getByLabelText("Password"), "StrongPassword123!");
    await user.click(form.getByRole("button", { name: "Sign In", exact: true }));

    await waitFor(() => expect(mocks.fetchWithCsrf).toHaveBeenCalledWith(
      "/api/v1/auth/login",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ email: "customer@example.test", password: "StrongPassword123!" }),
      }),
    ));
    expect(mocks.completeLogin).toHaveBeenCalledWith(session);
    expect(mocks.push).toHaveBeenCalledWith("/dashboard");
  });

  it("shows backend authentication errors without attempting to establish a session", async () => {
    const user = userEvent.setup();
    mocks.fetchWithCsrf.mockResolvedValueOnce(jsonResponse({
      title: "Authentication failed",
      detail: "Invalid email or password.",
      status: 401,
    }, 401));

    render(<AuthForm initialTab="signin" />);
    const form = within(screen.getByLabelText("Email", { selector: "#signin-email" }).closest("form")!);
    await user.type(form.getByLabelText("Email"), "wrong@example.test");
    await user.type(form.getByLabelText("Password"), "IncorrectPassword123!");
    await user.click(form.getByRole("button", { name: "Sign In", exact: true }));

    expect(await screen.findByText("Invalid email or password.")).toBeInTheDocument();
    expect(mocks.completeLogin).not.toHaveBeenCalled();
    expect(mocks.push).not.toHaveBeenCalled();
  });

  it("rejects mismatched signup passwords before sending a registration request", async () => {
    const user = userEvent.setup();
    render(<AuthForm initialTab="signup" />);

    const form = within(screen.getByLabelText("Email", { selector: "#signup-email" }).closest("form")!);
    await user.type(form.getByLabelText("Full Name"), "Test Customer");
    await user.type(form.getByLabelText("Email"), "new@example.test");
    await user.type(form.getByLabelText("Password"), "StrongPassword123!");
    await user.type(form.getByLabelText("Confirm Password"), "DifferentPassword123!");
    await user.click(form.getByRole("button", { name: "Create Account", exact: true }));

    expect(await screen.findByText("Passwords do not match.")).toBeInTheDocument();
    expect(mocks.fetchWithCsrf).not.toHaveBeenCalled();
  });

  it("registers a new account and directs the customer to sign in", async () => {
    const user = userEvent.setup();
    mocks.fetchWithCsrf.mockResolvedValueOnce(jsonResponse({
      id: "new-user-1",
      email: "new@example.test",
      fullName: "New Customer",
      status: "active",
    }, 201));

    render(<AuthForm initialTab="signup" />);
    const form = within(screen.getByLabelText("Email", { selector: "#signup-email" }).closest("form")!);
    await user.type(form.getByLabelText("Full Name"), "New Customer");
    await user.type(form.getByLabelText("Email"), "new@example.test");
    await user.type(form.getByLabelText("Password"), "StrongPassword123!");
    await user.type(form.getByLabelText("Confirm Password"), "StrongPassword123!");
    await user.click(form.getByRole("button", { name: "Create Account", exact: true }));

    expect(await screen.findByText(
      "Your account was created successfully. Please sign in with your new credentials.",
    )).toBeInTheDocument();
    expect(mocks.completeLogin).not.toHaveBeenCalled();
  });
});
