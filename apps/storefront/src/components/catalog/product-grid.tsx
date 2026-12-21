import type { CatalogCardDto } from "@esmaili/catalog-domain"
import type { CatalogView } from "@/lib/catalog/filter-url"
import { ProductCard } from "./product-card"
import styles from "./product.module.css"
import { ResultRow } from "./result-row"

type ProductResultsProps = Readonly<{
  products: readonly CatalogCardDto[]
  view: CatalogView
}>

export function ProductResults({ products, view }: ProductResultsProps) {
  const Item = view === "grid" ? ProductCard : ResultRow
  return (
    <ul className={view === "grid" ? styles.grid : styles.list} data-view={view} aria-label="محصولات">
      {products.map((card) => (
        <li key={card.id}>
          <Item card={card} />
        </li>
      ))}
    </ul>
  )
}
