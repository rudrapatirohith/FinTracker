import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import AIAssistant from "@/components/dashboard/ai-assistant";

const mocks = vi.hoisted(() => ({
  apiRequest: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/dashboard",
}));

vi.mock("@/components/auth/auth-provider", () => ({
  useAuth: () => ({ accessToken: "ai-test-token" }),
}));

vi.mock("@/lib/api", () => ({
  API: { aiChat: "/api/v1/ai/chat" },
  apiRequest: mocks.apiRequest,
}));

describe("AIAssistant", () => {
  beforeEach(() => {
    mocks.apiRequest.mockReset();
    mocks.apiRequest.mockResolvedValue({ response: "Your recorded income exceeds your recorded expenses." });
  });

  it("submits a customer question to the Core API and renders the response", async () => {
    const user = userEvent.setup();
    render(<AIAssistant />);

    await user.click(screen.getByRole("button", { name: "Open FinTracker assistant" }));
    const input = screen.getByRole("textbox", { name: "Ask FinTracker a question" });
    await user.type(input, "Summarize my cash flow.");
    await user.click(screen.getByRole("button", { name: "Send message" }));

    await waitFor(() => expect(mocks.apiRequest).toHaveBeenCalledWith(
      "/api/v1/ai/chat",
      "ai-test-token",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ message: "Summarize my cash flow.", history: [] }),
      }),
    ));
    expect(await screen.findByText("Your recorded income exceeds your recorded expenses.")).toBeInTheDocument();
    expect(screen.getByText("Summarize my cash flow.")).toBeInTheDocument();
  });

  it("renders a provider failure as an assistant message rather than losing the prompt", async () => {
    const user = userEvent.setup();
    mocks.apiRequest.mockRejectedValueOnce(new Error("AI provider temporarily unavailable."));
    render(<AIAssistant />);

    await user.click(screen.getByRole("button", { name: "Open FinTracker assistant" }));
    await user.type(screen.getByRole("textbox", { name: "Ask FinTracker a question" }), "Review my loans.");
    await user.click(screen.getByRole("button", { name: "Send message" }));

    expect(await screen.findByText("AI provider temporarily unavailable.")).toBeInTheDocument();
    expect(screen.getByText("Review my loans.")).toBeInTheDocument();
  });

  it("explains when voice input is unsupported and leaves typed input available", async () => {
    const user = userEvent.setup();
    render(<AIAssistant />);

    await user.click(screen.getByRole("button", { name: "Open FinTracker assistant" }));
    await user.click(screen.getByRole("button", { name: "Start voice input" }));

    expect(await screen.findByText(/Voice input is not supported in this browser/)).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Ask FinTracker a question" })).toBeEnabled();
  });
});
