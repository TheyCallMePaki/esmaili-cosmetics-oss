import type { CatalogSuggestionsDto } from "@esmaili/catalog-domain"
import Link from "next/link"
import { FACET_LABELS } from "@/lib/catalog/active-filters"
import styles from "./listing.module.css"

const PATHS = { brand: "/brands", category: "/categories", concern: "/concerns" } as const

// Design map M9: grouped suggestions on one line above the results, only real matches.
export function SuggestionLine({ suggestions }: Readonly<{ suggestions: CatalogSuggestionsDto }>) {
  const entries = [...suggestions.brands, ...suggestions.categories, ...suggestions.concerns]
  if (!entries.length) return null
  return (
    <nav className={styles.suggestions} aria-label="پیشنهادها">
      <ul>
        {entries.map((entry) => (
          <li key={`${entry.kind}:${entry.handle}`}>
            <Link className={styles.chipLink} href={`${PATHS[entry.kind]}/${entry.handle}`}>
              {`${FACET_LABELS[entry.kind]}: ${entry.name}`}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  )
}
