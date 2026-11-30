"use client"

import { useEffect } from "react"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { ChevronLeft, ChevronRight } from "lucide-react"

interface TablePaginationProps {
  page: number
  pageSize: number
  totalItems: number
  onPageChange: (page: number) => void
  onPageSizeChange: (pageSize: number) => void
}

/**
 * Shared pagination controls for financial record tables.
 * Page size is selectable per table; changing it resets the table to page one.
 */
export function TablePagination({
  page,
  pageSize,
  totalItems,
  onPageChange,
  onPageSizeChange,
}: TablePaginationProps) {
  // Keep the preferred page size consistent across financial tables and routes.
  useEffect(() => {
    const savedPageSize = Number(window.localStorage.getItem("fintracker-table-page-size"))
    if ([10, 25, 50, 100].includes(savedPageSize) && savedPageSize !== pageSize) {
      onPageSizeChange(savedPageSize)
    }
  }, [onPageSizeChange, pageSize])

  const pageCount = Math.max(1, Math.ceil(totalItems / pageSize))
  const safePage = Math.min(page, pageCount)
  const firstItem = totalItems === 0 ? 0 : (safePage - 1) * pageSize + 1
  const lastItem = Math.min(safePage * pageSize, totalItems)

  return (
    <div className="mt-4 flex flex-col gap-3 border-t pt-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex flex-wrap items-center gap-3">
        <p className="text-sm text-muted-foreground">
          Showing {firstItem}–{lastItem} of {totalItems}
        </p>
        <div className="flex items-center gap-2">
          <span className="text-sm text-muted-foreground">Rows per page</span>
          <Select
            value={String(pageSize)}
            onValueChange={(value) => {
              const nextPageSize = Number(value)
              window.localStorage.setItem("fintracker-table-page-size", String(nextPageSize))
              onPageSizeChange(nextPageSize)
              onPageChange(1)
            }}
          >
            <SelectTrigger className="h-8 w-[76px]" aria-label="Rows per page">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {[10, 25, 50, 100].map((size) => (
                <SelectItem key={size} value={String(size)}>{size}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
      <div className="flex items-center gap-2">
        <span className="text-sm text-muted-foreground">Page</span>
        <Select value={String(safePage)} onValueChange={(value) => onPageChange(Number(value))}>
          <SelectTrigger className="h-8 w-[76px]" aria-label="Go to page">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {Array.from({ length: pageCount }, (_, index) => index + 1).map((pageNumber) => (
              <SelectItem key={pageNumber} value={String(pageNumber)}>{pageNumber}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <span className="text-sm text-muted-foreground">of {pageCount}</span>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => onPageChange(Math.max(1, safePage - 1))}
          disabled={safePage === 1}
        >
          <ChevronLeft className="mr-1 h-4 w-4" />
          Previous
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => onPageChange(Math.min(pageCount, safePage + 1))}
          disabled={safePage === pageCount}
        >
          Next
          <ChevronRight className="ml-1 h-4 w-4" />
        </Button>
      </div>
    </div>
  )
}
