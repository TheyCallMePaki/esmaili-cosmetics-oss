import type { CatalogImageDto } from "@esmaili/catalog-domain"
import styles from "./product.module.css"

type CatalogImageProps = Readonly<{
  image: CatalogImageDto
  sizes: string
  alt?: string
  // The first product image is the page's largest paint, so it is not lazy.
  priority?: boolean
}>

const srcSet = (image: CatalogImageDto, type: "image/avif" | "image/webp") =>
  image.sources
    .filter((source) => source.type === type)
    .sort((left, right) => left.width - right.width)
    .map((source) => `${source.src} ${source.width}w`)
    .join(", ")

// Derivatives are already sized and encoded by the reviewed media pipeline, so
// they are served as-is instead of through the Next image optimizer.
export function CatalogImage({ image, sizes, alt = "", priority = false }: CatalogImageProps) {
  const avif = srcSet(image, "image/avif")
  const webp = srcSet(image, "image/webp")
  const fallback = [...image.sources].sort((left, right) => left.width - right.width)[0]

  return (
    <picture className={styles.picture}>
      {avif ? <source type="image/avif" srcSet={avif} sizes={sizes} /> : null}
      {webp ? <source type="image/webp" srcSet={webp} sizes={sizes} /> : null}
      <img
        className={styles.image}
        src={fallback?.src}
        width={image.width}
        height={image.height}
        alt={alt}
        loading={priority ? "eager" : "lazy"}
        fetchPriority={priority ? "high" : undefined}
        decoding="async"
      />
    </picture>
  )
}
