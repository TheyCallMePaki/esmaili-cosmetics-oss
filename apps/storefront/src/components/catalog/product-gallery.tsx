import type { CatalogImageDto, CatalogTextureScaleDto } from "@esmaili/catalog-domain"
import { formatNumber } from "@/lib/catalog/format"
import { CatalogImage } from "./catalog-image"
import styles from "./product-detail.module.css"

// Matches the CSS slide rules in product-detail.module.css.
export const MAX_GALLERY_IMAGES = 12

const altFor = (image: CatalogImageDto, title: string, position: number) =>
  image.alt.trim() || `${title}، تصویر ${formatNumber(position)}`

// Design map M10: the thumbnails are native radios, so arrow keys move between
// them and the chosen image shows through CSS alone, with or without JavaScript.
export function ProductGallery({ images, title }: Readonly<{ images: readonly CatalogImageDto[]; title: string }>) {
  const shown = images.slice(0, MAX_GALLERY_IMAGES)
  return (
    <div className={styles.gallery} role="group" aria-label="تصاویر محصول">
      <div className={styles.stage}>
        {shown.map((image, index) => (
          <div className={styles.slide} key={`${image.sources[0]?.src}-${index}`}>
            <CatalogImage
              image={image}
              sizes="(min-width: 64rem) 34rem, calc(100vw - 2rem)"
              alt={altFor(image, title, index + 1)}
              priority={index === 0}
            />
          </div>
        ))}
      </div>
      {shown.length > 1 ? (
        <div className={styles.thumbs}>
          {shown.map((image, index) => (
            <label className={styles.thumb} key={`${image.sources[0]?.src}-${index}`}>
              <input
                className={styles.thumbInput}
                type="radio"
                name="product-image"
                aria-label={`تصویر ${formatNumber(index + 1)} از ${formatNumber(shown.length)}`}
                defaultChecked={index === 0}
              />
              <CatalogImage image={image} sizes="4rem" />
            </label>
          ))}
        </div>
      ) : null}
    </div>
  )
}

const KIND_LABELS: Readonly<Record<CatalogTextureScaleDto["kind"], string>> = {
  texture: "بافت",
  scale: "اندازه",
}

// Design map M15: approved texture and scale shots only, after the main gallery.
export function TextureScaleStrip({ items, title }: Readonly<{ items: readonly CatalogTextureScaleDto[]; title: string }>) {
  if (!items.length) return null
  return (
    <section className={styles.strip} aria-labelledby="texture-scale-title">
      <h2 className={styles.stripTitle} id="texture-scale-title">بافت و اندازه</h2>
      <ul className={styles.stripList}>
        {items.map((item, index) => (
          <li key={`${item.image.sources[0]?.src}-${index}`}>
            <figure className={styles.stripFigure}>
              <div className={styles.stripImage}>
                <CatalogImage
                  image={item.image}
                  sizes="7rem"
                  alt={item.image.alt.trim() || `${KIND_LABELS[item.kind]} ${title}`}
                />
              </div>
              <figcaption>{KIND_LABELS[item.kind]}</figcaption>
            </figure>
          </li>
        ))}
      </ul>
    </section>
  )
}
