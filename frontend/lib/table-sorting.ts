export type TableSortDirection = "asc" | "desc"

export type TableSortValue = string | number | null | undefined

/**
 * Sorts the already-filtered rows before pagination. The original row index is
 * used as a stable tie-breaker so equal values never jump around between clicks.
 * Missing converted amounts remain at the bottom in either direction.
 */
export function sortTableRows<T>(
  rows: readonly T[],
  direction: TableSortDirection,
  getValue: (row: T) => TableSortValue,
): T[] {
  const multiplier = direction === "asc" ? 1 : -1

  return rows
    .map((row, index) => ({ row, index, value: getValue(row) }))
    .sort((left, right) => {
      if (left.value == null && right.value != null) return 1
      if (left.value != null && right.value == null) return -1
      if (left.value == null && right.value == null) return left.index - right.index

      const comparison = typeof left.value === "number" && typeof right.value === "number"
        ? left.value - right.value
        : String(left.value).localeCompare(String(right.value), undefined, { numeric: true })

      return comparison === 0 ? left.index - right.index : comparison * multiplier
    })
    .map(({ row }) => row)
}
