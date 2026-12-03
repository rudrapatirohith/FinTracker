import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ForgotPasswordPage from "@/app/auth/forgot-password/page";
import ResetPasswordPage from "@/app/auth/reset-password/page";

const mocks = vi.hoisted(() => ({
  fetchWithCsrf: vi.fn(),
  replace: vi.fn(),
  searchParams: new URLSearchParams("token=one-time-token"),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: mocks.replace }),
  useSearchParams: () => mocks.searchParams,
}));

vi.mock("@/lib/api", () => ({
  AUTH_API: {
    forgotPassword: "/api/v1/auth/password/forgot",
    resetPassword: "/api/v1/auth/password/reset",
  },
  fetchWithCsrf: mocks.fetchWithCsrf,
}));

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("password recovery pages", () => {
  beforeEach(() => {
    mocks.fetchWithCsrf.mockReset();
    mocks.replace.mockReset();
    mocks.searchParams = new URLSearchParams("token=one-time-token");
  });

  it("submits forgot-password email and displays the privacy-preserving confirmation", async () => {
    const user = userEvent.setup();
    mocks.fetchWithCsrf.mockResolvedValueOnce(jsonResponse({}, 202));
    render(<ForgotPasswordPage />);

    await user.type(screen.getByLabelText("Email"), "customer@example.test");
    await user.click(screen.getByRole("button", { name: "Send reset link" }));

    await waitFor(() => expect(mocks.fetchWithCsrf).toHaveBeenCalledWith(
      "/api/v1/auth/password/forgot",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ email: "customer@example.test" }),
      }),
    ));
    expect(await screen.findByText(
      "If an account exists for this email, a reset link will be sent shortly. Check your inbox.",
    )).toBeInTheDocument();
  });

  it("surfaces password-recovery API errors without replacing the generic success path", async () => {
    const user = userEvent.setup();
    mocks.fetchWithCsrf.mockResolvedValueOnce(jsonResponse({
      detail: "Password recovery is temporarily unavailable.",
    }, 503));
    render(<ForgotPasswordPage />);

    await user.type(screen.getByLabelText("Email"), "customer@example.test");
    await user.click(screen.getByRole("button", { name: "Send reset link" }));

    expect(await screen.findByText("Password recovery is temporarily unavailable.")).toBeInTheDocument();
  });

  it("rejects missing token, mismatched password, and short passwords before the API call", async () => {
    const user = userEvent.setup();
    mocks.searchParams = new URLSearchParams();
    const { rerender } = render(<ResetPasswordPage />);

    await user.type(screen.getByLabelText("New Password"), "StrongPassword123!");
    await user.type(screen.getByLabelText("Confirm Password"), "StrongPassword123!");
    await user.click(screen.getByRole("button", { name: "Update Password" }));
    expect(await screen.findByText(/missing its token/i)).toBeInTheDocument();
    expect(mocks.fetchWithCsrf).not.toHaveBeenCalled();

    mocks.searchParams = new URLSearchParams("token=one-time-token");
    rerender(<ResetPasswordPage />);
    await user.clear(screen.getByLabelText("New Password"));
    await user.clear(screen.getByLabelText("Confirm Password"));
    await user.type(screen.getByLabelText("New Password"), "StrongPassword123!");
    await user.type(screen.getByLabelText("Confirm Password"), "DifferentPassword123!");
    await user.click(screen.getByRole("button", { name: "Update Password" }));
    expect(await screen.findByText("The passwords do not match.")).toBeInTheDocument();
    expect(mocks.fetchWithCsrf).not.toHaveBeenCalled();

    await user.clear(screen.getByLabelText("New Password"));
    await user.clear(screen.getByLabelText("Confirm Password"));
    await user.type(screen.getByLabelText("New Password"), "short");
    await user.type(screen.getByLabelText("Confirm Password"), "short");
    await user.click(screen.getByRole("button", { name: "Update Password" }));
    expect(await screen.findByText("Password must contain between 12 and 128 characters.")).toBeInTheDocument();
    expect(mocks.fetchWithCsrf).not.toHaveBeenCalled();
  });

  it("submits the one-time token and new password, then confirms success", async () => {
    const user = userEvent.setup();
    mocks.fetchWithCsrf.mockResolvedValueOnce(jsonResponse({}, 204));
    render(<ResetPasswordPage />);

    await user.type(screen.getByLabelText("New Password"), "StrongPassword123!");
    await user.type(screen.getByLabelText("Confirm Password"), "StrongPassword123!");
    await user.click(screen.getByRole("button", { name: "Update Password" }));

    await waitFor(() => expect(mocks.fetchWithCsrf).toHaveBeenCalledWith(
      "/api/v1/auth/password/reset",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ token: "one-time-token", newPassword: "StrongPassword123!" }),
      }),
    ));
    expect(await screen.findByText("Your password has been updated. You can now sign in.")).toBeInTheDocument();
  });

  it("displays an expired or replayed token response without clearing the form", async () => {
    const user = userEvent.setup();
    mocks.fetchWithCsrf.mockResolvedValueOnce(jsonResponse({
      detail: "This password reset link is invalid or has expired.",
    }, 400));
    render(<ResetPasswordPage />);

    await user.type(screen.getByLabelText("New Password"), "StrongPassword123!");
    await user.type(screen.getByLabelText("Confirm Password"), "StrongPassword123!");
    await user.click(screen.getByRole("button", { name: "Update Password" }));

    expect(await screen.findByText("This password reset link is invalid or has expired.")).toBeInTheDocument();
    expect(screen.getByLabelText("New Password")).toHaveValue("StrongPassword123!");
  });
});
