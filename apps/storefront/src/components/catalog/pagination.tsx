import Link from "next/link"
import { formatNumber } from "@/lib/catalog/format"
import { type CatalogUrlMode, type CatalogUrlState, catalogHref, withCatalogChanges } from "@/lib/catalog/filter-url"
import styles from "./listing.module.css"

type PaginationProps = Readonly<{
  basePath: string
  mode: CatalogUrlMode
  state: CatalogUrlState
  pageCount: number
}>

const visiblePages = (current: number, pageCount: number): (number | "gap")[] => {
  const pages = [...new Set([1, current - 1, current, current + 1, pageCount])]
    .filter((page) => page >= 1 && page <= pageCount)
    .sort((left, right) => left - right)
  return pages.flatMap((page, index) => {
    const previous = pages[index - 1]
    if (previous === undefined || page - previous === 1) return [page]
    return page - previous === 2 ? [previous + 1, page] : ["gap" as const, page]
  })
}

export function Pagination({ basePath, mode, state, pageCount }: PaginationProps) {
  if (pageCount <= 1) return null
  const current = Math.min(state.page, pageCount)
  const href = (page: number) => catalogHref(basePath, withCatalogChanges(state, { page }), mode)

  return (
    <nav className={styles.pagination} aria-label="صفحه‌بندی">
      <p className={styles.pageOf}>صفحه {formatNumber(current)} از {formatNumber(pageCount)}</p>
      <div className={styles.pageControls}>
        {current > 1 ? <Link className={styles.pageStep} href={href(current - 1)}>صفحه قبل</Link> : null}
        <ul className={styles.pageList} aria-label="شماره صفحه‌ها">
          {visiblePages(current, pageCount).map((page, index) =>
            page === "gap" ? (
              <li key={`gap-${index}`} aria-hidden="true" className={styles.pageGap}>…</li>
            ) : (
              <li key={page}>
                <Link
                  className={styles.pageLink}
                  href={href(page)}
                  aria-label={`صفحه ${formatNumber(page)}`}
                  aria-current={page === current ? "page" : undefined}
                >
                  {formatNumber(page)}
                </Link>
              </li>
            ),
          )}
        </ul>
        {current < pageCount ? <Link className={styles.pageStep} href={href(current + 1)}>صفحه بعد</Link> : null}
      </div>
    </nav>
  )
}
