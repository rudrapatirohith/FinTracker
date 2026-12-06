"use client"

import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react"
import { Button } from "@/components/ui/button"
import { TableHead } from "@/components/ui/table"
import type { TableSortDirection } from "@/lib/table-sorting"

interface SortableTableHeadProps {
  label: string
  field: "date" | "amount"
  activeField: "date" | "amount"
  direction: TableSortDirection
  onSort: (field: "date" | "amount") => void
  className?: string
}

/** Accessible, reusable sort control for financial table columns. */
export function SortableTableHead({
  label,
  field,
  activeField,
  direction,
  onSort,
  className,
}: SortableTableHeadProps) {
  const active = activeField === field
  const Icon = active ? (direction === "asc" ? ArrowUp : ArrowDown) : ArrowUpDown
  const nextDirection = active
    ? (direction === "asc" ? "descending" : "ascending")
    : (field === "date" ? "descending" : "ascending")

  return (
    <TableHead aria-sort={active ? (direction === "asc" ? "ascending" : "descending") : "none"} className={className}>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="-ml-3 h-8 gap-1.5 px-3 font-medium"
        onClick={() => onSort(field)}
        aria-label={`Sort by ${label} ${nextDirection}`}
      >
        {label}
        <Icon aria-hidden="true" className="h-3.5 w-3.5 text-muted-foreground" />
      </Button>
    </TableHead>
  )
}
