"use client"

import { Search, SlidersHorizontal } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"

export interface WorkflowFilterOption {
  label: string
  value: string
}

interface WorkflowTableToolbarProps {
  searchValue: string
  onSearchChange: (value: string) => void
  searchPlaceholder?: string
  filterValue?: string
  onFilterChange?: (value: string) => void
  filterOptions?: WorkflowFilterOption[]
  filterPlaceholder?: string
  dateFrom?: string
  dateTo?: string
  onDateFromChange?: (value: string) => void
  onDateToChange?: (value: string) => void
  onClear?: () => void
}

export function WorkflowTableToolbar({
  searchValue,
  onSearchChange,
  searchPlaceholder = "Search records...",
  filterValue,
  onFilterChange,
  filterOptions = [],
  filterPlaceholder = "All categories",
  dateFrom,
  dateTo,
  onDateFromChange,
  onDateToChange,
  onClear,
}: WorkflowTableToolbarProps) {
  const hasFilters = Boolean(searchValue || (filterValue && filterValue !== "all") || dateFrom || dateTo)

  return (
    <div className="mb-4 flex flex-col gap-3 rounded-lg border bg-muted/20 p-3 lg:flex-row lg:items-center">
      <div className="relative min-w-0 flex-1">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={searchValue}
          onChange={(event) => onSearchChange(event.target.value)}
          placeholder={searchPlaceholder}
          aria-label="Search table records"
          className="pl-9"
        />
      </div>
      {filterOptions.length > 0 && onFilterChange && (
        <div className="flex min-w-[170px] items-center gap-2">
          <SlidersHorizontal className="h-4 w-4 shrink-0 text-muted-foreground" />
          <Select value={filterValue || "all"} onValueChange={onFilterChange}>
            <SelectTrigger aria-label="Filter table records">
              <SelectValue placeholder={filterPlaceholder} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{filterPlaceholder}</SelectItem>
              {filterOptions.map((option) => (
                <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}
      {onDateFromChange && (
        <Input
          type="date"
          aria-label="From date"
          value={dateFrom || ""}
          onChange={(event) => onDateFromChange(event.target.value)}
          className="w-full lg:w-[155px]"
        />
      )}
      {onDateToChange && (
        <Input
          type="date"
          aria-label="To date"
          value={dateTo || ""}
          min={dateFrom || undefined}
          onChange={(event) => onDateToChange(event.target.value)}
          className="w-full lg:w-[155px]"
        />
      )}
      {onClear && hasFilters && (
        <Button type="button" variant="ghost" size="sm" onClick={onClear}>Clear filters</Button>
      )}
    </div>
  )
}
