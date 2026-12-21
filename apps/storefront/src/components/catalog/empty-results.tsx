import Link from "next/link"
import { type FacetNames, activeFilters, withoutFilters } from "@/lib/catalog/active-filters"
import { type CatalogUrlMode, type CatalogUrlState, catalogHref } from "@/lib/catalog/filter-url"
import styles from "./listing.module.css"

type EmptyResultsProps = Readonly<{
  basePath: string
  mode: CatalogUrlMode
  state: CatalogUrlState
  names: FacetNames
  parent: Readonly<{ href: string; label: string }>
  message?: string
}>

export function EmptyResults({ basePath, mode, state, names, parent, message }: EmptyResultsProps) {
  const filters = activeFilters(state, names)
  return (
    <div className={styles.empty} role="status">
      {filters.length ? (
        <>
          <h2 className={styles.emptyTitle}>با این فیلترها محصولی پیدا نشد</h2>
          <p>فیلترهای فعال: {filters.map((filter) => filter.label).join("، ")}</p>
        </>
      ) : (
        <h2 className={styles.emptyTitle}>{message ?? "در حال حاضر محصولی در این بخش نیست."}</h2>
      )}
      <div className={styles.emptyActions}>
        {filters.length ? (
          <Link className={styles.primaryLink} href={catalogHref(basePath, withoutFilters(state), mode)}>
            پاک کردن همه فیلترها
          </Link>
        ) : null}
        {parent.href !== basePath ? <Link className={styles.quietLink} href={parent.href}>{parent.label}</Link> : null}
      </div>
    </div>
  )
}
