import Link from "next/link"
import {
  type CatalogSort,
  type CatalogUrlMode,
  type CatalogUrlState,
  catalogHref,
  sortsFor,
  withCatalogChanges,
} from "@/lib/catalog/filter-url"
import styles from "./listing.module.css"

export const SORT_LABELS: Readonly<Record<CatalogSort, string>> = {
  relevance: "مرتبط‌ترین",
  newest: "جدیدترین",
  price_asc: "قیمت، کم به زیاد",
  price_desc: "قیمت، زیاد به کم",
}

type SortMenuProps = Readonly<{ basePath: string; mode: CatalogUrlMode; state: CatalogUrlState }>

// A native disclosure keeps the menu keyboard-operable and usable without JavaScript.
export function SortMenu({ basePath, mode, state }: SortMenuProps) {
  return (
    <details className={styles.sort}>
      <summary className={styles.control}>{`مرتب‌سازی: ${SORT_LABELS[state.sort]}`}</summary>
      <ul className={styles.sortList} aria-label="ترتیب نتایج">
        {sortsFor(mode).map((sort) => (
          <li key={sort}>
            <Link
              href={catalogHref(basePath, withCatalogChanges(state, { sort }), mode)}
              aria-current={sort === state.sort ? "true" : undefined}
            >
              {SORT_LABELS[sort]}
            </Link>
          </li>
        ))}
      </ul>
    </details>
  )
}
