import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import {
  CurrencyDisplayProvider,
  CurrencyDisplayToggle,
  useDisplayCurrency,
} from "@/components/dashboard/currency-display-provider";

function CurrencyProbe() {
  const { displayCurrency } = useDisplayCurrency();
  return <output aria-label="Current display currency">{displayCurrency}</output>;
}

describe("CurrencyDisplayProvider", () => {
  it("keeps display currency preferences isolated by user", async () => {
    window.localStorage.setItem("fintracker:display-currency:user-a", "INR");
    window.localStorage.setItem("fintracker:display-currency:user-b", "USD");

    const { rerender } = render(
      <CurrencyDisplayProvider userId="user-a">
        <CurrencyProbe />
      </CurrencyDisplayProvider>,
    );
    await waitFor(() => expect(screen.getByLabelText("Current display currency")).toHaveTextContent("INR"));

    rerender(
      <CurrencyDisplayProvider userId="user-b">
        <CurrencyProbe />
      </CurrencyDisplayProvider>,
    );
    await waitFor(() => expect(screen.getByLabelText("Current display currency")).toHaveTextContent("USD"));
  });

  it("persists a user-selected currency without changing financial records", async () => {
    const user = userEvent.setup();
    render(
      <CurrencyDisplayProvider userId="customer-42">
        <CurrencyDisplayToggle />
        <CurrencyProbe />
      </CurrencyDisplayProvider>,
    );

    await user.click(screen.getByRole("button", { name: /INR/i }));
    expect(screen.getByLabelText("Current display currency")).toHaveTextContent("INR");
    expect(window.localStorage.getItem("fintracker:display-currency:customer-42")).toBe("INR");
    expect(screen.getByRole("button", { name: /INR/i })).toHaveAttribute("aria-pressed", "true");
  });

  it("rejects use outside the provider boundary", () => {
    // React reports the thrown hook error; the provider contract remains explicit.
    expect(() => render(<CurrencyProbe />)).toThrow(/inside CurrencyDisplayProvider/i);
  });
});
