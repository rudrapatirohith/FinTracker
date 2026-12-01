import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { Button } from "./button";

describe("Button", () => {
  it("renders its accessible name and applies the requested variant", () => {
    render(<Button variant="destructive">Delete record</Button>);

    const button = screen.getByRole("button", { name: "Delete record" });

    expect(button).toBeInTheDocument();
    expect(button).toHaveClass("bg-destructive");
  });

  it("does not invoke its action while disabled", async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();

    render(
      <Button disabled onClick={onClick}>
        Save changes
      </Button>
    );

    const button = screen.getByRole("button", { name: "Save changes" });
    await user.click(button);

    expect(button).toBeDisabled();
    expect(onClick).not.toHaveBeenCalled();
  });

  it("renders an accessible link when used with asChild", () => {
    render(
      <Button asChild>
        <a href="/dashboard">Open dashboard</a>
      </Button>
    );

    expect(
      screen.getByRole("link", { name: "Open dashboard" })
    ).toHaveAttribute("href", "/dashboard");
  });
});
