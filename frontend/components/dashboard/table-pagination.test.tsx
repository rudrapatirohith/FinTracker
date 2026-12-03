import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { TablePagination } from "@/components/dashboard/table-pagination";

describe("TablePagination", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("shows the correct visible record range and page count", () => {
    render(
      <TablePagination page={2} pageSize={10} totalItems={27}
        onPageChange={vi.fn()} onPageSizeChange={vi.fn()} />,
    );

    expect(screen.getByText("Showing 11–20 of 27")).toBeInTheDocument();
    expect(screen.getByText("of 3")).toBeInTheDocument();
  });

  it("disables previous on the first page and next on the last page", () => {
    const { rerender } = render(
      <TablePagination page={1} pageSize={10} totalItems={20}
        onPageChange={vi.fn()} onPageSizeChange={vi.fn()} />,
    );
    expect(screen.getByRole("button", { name: /previous/i })).toBeDisabled();
    expect(screen.getByRole("button", { name: /next/i })).toBeEnabled();

    rerender(
      <TablePagination page={2} pageSize={10} totalItems={20}
        onPageChange={vi.fn()} onPageSizeChange={vi.fn()} />,
    );
    expect(screen.getByRole("button", { name: /next/i })).toBeDisabled();
  });

  it("requests the adjacent page when previous and next are activated", async () => {
    const user = userEvent.setup();
    const onPageChange = vi.fn();
    render(
      <TablePagination page={2} pageSize={10} totalItems={27}
        onPageChange={onPageChange} onPageSizeChange={vi.fn()} />,
    );

    await user.click(screen.getByRole("button", { name: /previous/i }));
    await user.click(screen.getByRole("button", { name: /next/i }));

    expect(onPageChange).toHaveBeenNthCalledWith(1, 1);
    expect(onPageChange).toHaveBeenNthCalledWith(2, 3);
  });

  it("renders a stable empty range when there are no records", () => {
    render(
      <TablePagination page={1} pageSize={10} totalItems={0}
        onPageChange={vi.fn()} onPageSizeChange={vi.fn()} />,
    );
    expect(screen.getByText("Showing 0–0 of 0")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /previous/i })).toBeDisabled();
    expect(screen.getByRole("button", { name: /next/i })).toBeDisabled();
  });

  it("restores a valid saved page size for the current table", () => {
    window.localStorage.setItem("fintracker-table-page-size", "25");
    const onPageSizeChange = vi.fn();
    render(
      <TablePagination page={1} pageSize={10} totalItems={30}
        onPageChange={vi.fn()} onPageSizeChange={onPageSizeChange} />,
    );
    expect(onPageSizeChange).toHaveBeenCalledWith(25);
  });
});
