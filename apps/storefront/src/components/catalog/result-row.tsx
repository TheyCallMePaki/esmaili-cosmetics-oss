import type { CatalogCardDto } from "@esmaili/catalog-domain"
import Link from "next/link"
import { sizeLabel } from "@/lib/catalog/format"
import { CatalogImage } from "./catalog-image"
import { Price } from "./price"
import { productHref } from "./product-card"
import styles from "./product.module.css"
import { StockLabel } from "./stock-label"

export function ResultRow({ card }: Readonly<{ card: CatalogCardDto }>) {
  const size = sizeLabel(card.selectedVariant)
  return (
    <article className={styles.row} data-availability={card.selectedVariant.availability}>
      <div className={styles.rowImage}>
        <CatalogImage image={card.primaryImage} sizes="6rem" />
      </div>
      <div className={styles.rowProduct}>
        <p className={styles.brand}><bdi>{card.brand.name}</bdi></p>
        <h3 className={styles.title}>
          <Link className={styles.link} href={productHref(card)}>{card.title}</Link>
        </h3>
        {size ? <p className={styles.size}>{size}</p> : null}
      </div>
      {card.concerns.length ? (
        <p className={styles.purpose}>
          <span className="visuallyHidden">کاربرد: </span>
          {card.concerns.map((concern) => concern.name).join("، ")}
        </p>
      ) : (
        <span className={styles.purpose} aria-hidden="true" />
      )}
      <StockLabel state={card.selectedVariant.availability} />
      <Price price={card.selectedVariant.price} />
    </article>
  )
}
