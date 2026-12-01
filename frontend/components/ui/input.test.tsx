import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { Input } from "./input";

describe("Input", () => {
  it("supports accessible labels, input types, and user entry", async () => {
    const user = userEvent.setup();

    render(
      <div>
        <label htmlFor="monthly-income">Monthly income</label>
        <Input id="monthly-income" type="number" placeholder="0.00" />
      </div>
    );

    const input = screen.getByRole("spinbutton", { name: "Monthly income" });
    await user.type(input, "4250");

    expect(input).toHaveAttribute("placeholder", "0.00");
    expect(input).toHaveValue(4250);
  });

  it("preserves disabled state", () => {
    render(
      <div>
        <label htmlFor="readonly-field">Read only amount</label>
        <Input id="readonly-field" disabled value="125.00" readOnly />
      </div>
    );

    expect(
      screen.getByRole("textbox", { name: "Read only amount" })
    ).toBeDisabled();
  });
});
