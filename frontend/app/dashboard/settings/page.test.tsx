import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import SettingsPage from "@/app/dashboard/settings/page";

const mocks = vi.hoisted(() => ({
  apiRequest: vi.fn(),
  fetchWithCsrf: vi.fn(),
}));

vi.mock("@/components/auth/auth-provider", () => ({
  useAuth: () => ({
    accessToken: "settings-test-token",
    user: { id: "user-settings-1", email: "customer@example.test" },
  }),
}));

vi.mock("@/lib/api", () => ({
  API: { profile: "/api/v1/profile" },
  AUTH_API: { forgotPassword: "/api/v1/auth/password/forgot" },
  apiRequest: mocks.apiRequest,
  fetchWithCsrf: mocks.fetchWithCsrf,
}));

const profile = {
  userId: "user-settings-1",
  email: "customer@example.test",
  fullName: "Existing Customer",
  avatarUrl: null,
  currencyPreference: "USD",
  timezone: "America/New_York",
  accountCreatedAt: "2026-01-01T00:00:00Z",
  profileUpdatedAt: "2026-11-01T00:00:00Z",
};

describe("SettingsPage", () => {
  beforeEach(() => {
    mocks.apiRequest.mockReset();
    mocks.fetchWithCsrf.mockReset();
    mocks.apiRequest.mockResolvedValue(profile);
    mocks.fetchWithCsrf.mockResolvedValue(new Response(null, { status: 200 }));
  });

  it("loads profile preferences and persists edits through the profile API", async () => {
    const user = userEvent.setup();
    mocks.apiRequest
      .mockResolvedValueOnce(profile)
      .mockResolvedValueOnce({ ...profile, fullName: "Updated Customer" });

    render(<SettingsPage />);
    await screen.findByRole("heading", { name: "Settings" });

    const nameInput = await screen.findByLabelText("Full Name");
    await user.clear(nameInput);
    await user.type(nameInput, "Updated Customer");
    await user.click(screen.getByRole("button", { name: "Save Changes" }));

    await waitFor(() => expect(mocks.apiRequest).toHaveBeenCalledTimes(2));
    expect(mocks.apiRequest).toHaveBeenLastCalledWith(
      "/api/v1/profile",
      "settings-test-token",
      expect.objectContaining({
        method: "PUT",
        body: JSON.stringify({
          fullName: "Updated Customer",
          currencyPreference: "USD",
          timezone: "America/New_York",
        }),
      }),
    );
    expect(await screen.findByText("Profile settings saved successfully!")).toBeInTheDocument();
  });

  it("uses a non-enumerating password-recovery confirmation", async () => {
    const user = userEvent.setup();
    render(<SettingsPage />);
    await screen.findByRole("heading", { name: "Settings" });

    await user.click(screen.getByRole("button", { name: "Reset Password" }));

    await waitFor(() => expect(mocks.fetchWithCsrf).toHaveBeenCalledWith(
      "/api/v1/auth/password/forgot",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ email: "customer@example.test" }),
      }),
    ));
    expect(await screen.findByText(
      "If this email is registered, you will receive a password reset link shortly.",
    )).toBeInTheDocument();
  });

  it("surfaces profile API failures instead of silently displaying stale settings", async () => {
    mocks.apiRequest.mockRejectedValueOnce(new Error("Profile service unavailable."));
    render(<SettingsPage />);

    expect(await screen.findByText("Profile service unavailable.")).toBeInTheDocument();
  });
});
