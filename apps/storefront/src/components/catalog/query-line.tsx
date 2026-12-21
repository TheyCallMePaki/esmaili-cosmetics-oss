import Link from "next/link"
import type { ReactNode } from "react"
import { type FacetNames, activeFilters, withoutFilters } from "@/lib/catalog/active-filters"
import { formatNumber } from "@/lib/catalog/format"
import {
  type CatalogUrlMode,
  type CatalogUrlState,
  type CatalogView,
  catalogHref,
  withCatalogChanges,
} from "@/lib/catalog/filter-url"
import styles from "./listing.module.css"
import { SortMenu } from "./sort"

type QueryLineProps = Readonly<{
  basePath: string
  mode: CatalogUrlMode
  state: CatalogUrlState
  total: number
  names: FacetNames
  showSort?: boolean
  filterTrigger?: ReactNode
}>

const VIEW_LABELS: Readonly<Record<CatalogView, string>> = { list: "فهرست", grid: "شبکه" }

export function QueryLine({ basePath, mode, state, total, names, showSort = true, filterTrigger }: QueryLineProps) {
  const filters = activeFilters(state, names)
  const href = (next: CatalogUrlState) => catalogHref(basePath, next, mode)

  return (
    <div className={styles.queryLine}>
      {filterTrigger}
      <p className={styles.count}>{formatNumber(total)} محصول</p>
      {filters.length ? (
        <ul className={styles.chips} aria-label="فیلترهای فعال">
          {filters.map((filter) => (
            <li key={filter.id}>
              <Link className={styles.chip} href={href(filter.without)} aria-label={`حذف فیلتر ${filter.label}`}>
                <span>{filter.label}</span>
                <span aria-hidden="true">×</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
      {filters.length >= 2 ? (
        <Link className={styles.clearAll} href={href(withoutFilters(state))}>پاک کردن همه فیلترها</Link>
      ) : null}
      <div className={styles.endControls}>
        <div className={styles.viewSwitch} role="group" aria-label="نحوه نمایش">
          {(["list", "grid"] as const).map((view) => (
            <Link
              key={view}
              className={styles.control}
              href={href(withCatalogChanges(state, { view, page: state.page }))}
              aria-current={view === state.view ? "true" : undefined}
            >
              {VIEW_LABELS[view]}
            </Link>
          ))}
        </div>
        {showSort ? <SortMenu basePath={basePath} mode={mode} state={state} /> : null}
      </div>
    </div>
  )
}
