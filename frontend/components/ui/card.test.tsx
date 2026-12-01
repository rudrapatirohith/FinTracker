import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "./card";

describe("Card", () => {
  it("renders the complete card content structure", () => {
    render(
      <Card>
        <CardHeader>
          <CardTitle>Account overview</CardTitle>
          <CardDescription>Current financial position</CardDescription>
        </CardHeader>
        <CardContent>Available balance: $2,400</CardContent>
        <CardFooter>Updated just now</CardFooter>
      </Card>
    );

    expect(screen.getByText("Account overview")).toBeInTheDocument();
    expect(
      screen.getByText("Current financial position")
    ).toBeInTheDocument();
    expect(screen.getByText("Available balance: $2,400")).toBeInTheDocument();
    expect(screen.getByText("Updated just now")).toBeInTheDocument();
  });

  it("forwards custom classes to the card container", () => {
    const { container } = render(<Card className="financial-summary">Summary</Card>);

    expect(container.firstElementChild).toHaveClass("financial-summary");
  });
});
