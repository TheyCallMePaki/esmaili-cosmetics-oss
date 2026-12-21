import type { CatalogProductDto } from "@esmaili/catalog-domain"
import { ProductCard } from "./product-card"
import styles from "./product-detail.module.css"

// Design map M14: the backend's order, two for the same need then one from the same
// brand, each labelled by why. A missing slot is hidden, never filled.
export function RelatedProducts({ related }: Readonly<{ related: CatalogProductDto["related"] }>) {
  const slots = [
    ...related.samePurpose.map((card) => ({ card, why: "برای همین نیاز" })),
    ...(related.sameBrand ? [{ card: related.sameBrand, why: "از همین برند" }] : []),
  ]
  if (!slots.length) return null
  return (
    <section className={styles.section} aria-labelledby="related-title">
      <h2 className={styles.sectionTitle} id="related-title">محصولات مرتبط</h2>
      <ul className={styles.related}>
        {slots.map(({ card, why }) => (
          <li className={styles.relatedSlot} key={card.id}>
            <p className={styles.relatedWhy} data-why>{why}</p>
            <ProductCard card={card} />
          </li>
        ))}
      </ul>
    </section>
  )
}
