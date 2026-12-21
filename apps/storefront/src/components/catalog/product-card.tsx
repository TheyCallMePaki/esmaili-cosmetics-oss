import type { CatalogCardDto } from "@esmaili/catalog-domain"
import Link from "next/link"
import { sizeLabel } from "@/lib/catalog/format"
import { CatalogImage } from "./catalog-image"
import { Price } from "./price"
import styles from "./product.module.css"
import { StockLabel } from "./stock-label"

export const productHref = (card: Pick<CatalogCardDto, "handle">) => `/products/${card.handle}`

export function ProductCard({ card }: Readonly<{ card: CatalogCardDto }>) {
  const size = sizeLabel(card.selectedVariant)
  return (
    <article className={styles.card} data-availability={card.selectedVariant.availability}>
      <div className={styles.imageWell}>
        <CatalogImage image={card.primaryImage} sizes="(min-width: 80rem) 18rem, (min-width: 64rem) 30vw, 50vw" />
      </div>
      <p className={styles.brand}><bdi>{card.brand.name}</bdi></p>
      <h3 className={styles.title}>
        <Link className={styles.link} href={productHref(card)}>{card.title}</Link>
      </h3>
      {size ? <p className={styles.size}>{size}</p> : null}
      <Price price={card.selectedVariant.price} />
      <StockLabel state={card.selectedVariant.availability} />
    </article>
  )
}
