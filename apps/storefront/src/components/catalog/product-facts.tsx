import type { CatalogProductDto } from "@esmaili/catalog-domain"
import styles from "./product-detail.module.css"

// Design map M12: only facts the store has reviewed; a missing claim stays absent.
export function ProductFacts({ facts }: Readonly<{ facts: CatalogProductDto["facts"] }>) {
  const reviewed = facts.filter((fact) => fact.reviewState === "reviewed")
  if (!reviewed.length) return null
  return (
    <section className={styles.section} aria-labelledby="product-facts-title">
      <h2 className={styles.sectionTitle} id="product-facts-title">مشخصات</h2>
      <dl className={styles.facts}>
        {reviewed.map((fact) => (
          <div className={styles.fact} key={`${fact.label}-${fact.value}`}>
            <dt>{fact.label}</dt>
            <dd>{fact.value}</dd>
          </div>
        ))}
      </dl>
      <p className={styles.factsSource}>بررسی‌شده توسط فروشگاه</p>
    </section>
  )
}
