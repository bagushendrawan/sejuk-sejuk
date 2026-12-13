import { Button } from '@/components/ui/button'
import {
  Pagination as PageNavigation,
  PaginationContent,
  PaginationItem,
} from '@/components/ui/pagination'
import { ChevronLeft as CaretLeftIcon, ChevronRight as CaretRightIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { ErrorText, Empty, Loading } from '.'

export function Resource({
  loading,
  error,
  reload,
  children,
}: {
  loading: boolean
  error: string
  reload: () => void
  children: ReactNode
}) {
  if (error)
    return (
      <>
        <ErrorText error={error} />
        <Button type="button" variant="outline" size="lg" onClick={reload}>
          Try again
        </Button>
      </>
    )
  if (loading) return <Loading />
  return children
}

export type PageMeta = { page: number; limit: number; total: number }

export function Pagination({
  meta,
  onPage,
}: {
  meta: PageMeta
  onPage: (page: number) => void
}) {
  const pages = Math.max(1, Math.ceil(meta.total / meta.limit))
  if (pages <= 1 && meta.page === 1) return null
  return (
    <PageNavigation className="my-4" aria-label="Pagination">
      <PaginationContent className="gap-3">
        <PaginationItem>
          <Button
            variant="outline"
            disabled={meta.page <= 1}
            onClick={() => onPage(meta.page - 1)}
          >
            <CaretLeftIcon data-icon="inline-start" />
            Previous
          </Button>
        </PaginationItem>
        <PaginationItem
          aria-current="page"
          className="text-sm text-muted-foreground"
        >
          Page {meta.page} of {pages}
        </PaginationItem>
        <PaginationItem>
          <Button
            variant="outline"
            disabled={meta.page >= pages}
            onClick={() => onPage(meta.page + 1)}
          >
            Next
            <CaretRightIcon data-icon="inline-end" />
          </Button>
        </PaginationItem>
      </PaginationContent>
    </PageNavigation>
  )
}

export function RecordList<T>({
  rows,
  title,
  render,
}: {
  rows: T[]
  title: string
  render: (row: T, index: number) => ReactNode
}) {
  return rows.length ? (
    <ul className="record-list">{rows.map(render)}</ul>
  ) : (
    <Empty title={title}>There are no records to display.</Empty>
  )
}
