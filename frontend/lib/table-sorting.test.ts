import { describe, expect, it } from "vitest"
import { sortTableRows } from "@/lib/table-sorting"

describe("sortTableRows", () => {
  const rows = [
    { id: "b", date: "2026-02-01", amount: 20 },
    { id: "a", date: "2026-01-01", amount: 10 },
    { id: "c", date: "2026-03-01", amount: 20 },
  ]

  it("sorts dates newest first or oldest first", () => {
    expect(sortTableRows(rows, "desc", (row) => row.date).map((row) => row.id))
      .toEqual(["c", "b", "a"])
    expect(sortTableRows(rows, "asc", (row) => row.date).map((row) => row.id))
      .toEqual(["a", "b", "c"])
  })

  it("sorts numeric amounts in either direction", () => {
    expect(sortTableRows(rows, "asc", (row) => row.amount).map((row) => row.id))
      .toEqual(["a", "b", "c"])
    expect(sortTableRows(rows, "desc", (row) => row.amount).map((row) => row.id))
      .toEqual(["b", "c", "a"])
  })

  it("keeps equal values stable", () => {
    expect(sortTableRows(rows, "desc", (row) => row.amount).map((row) => row.id))
      .toEqual(["b", "c", "a"])
  })

  it("keeps unavailable converted amounts at the bottom in either direction", () => {
    const mixed = [{ id: "missing", amount: null }, { id: "larger", amount: 20 }, { id: "smaller", amount: 10 }]
    expect(sortTableRows(mixed, "asc", (row) => row.amount).map((row) => row.id))
      .toEqual(["smaller", "larger", "missing"])
    expect(sortTableRows(mixed, "desc", (row) => row.amount).map((row) => row.id))
      .toEqual(["larger", "smaller", "missing"])
  })
})
