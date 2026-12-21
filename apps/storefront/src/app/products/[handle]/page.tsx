import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { Breadcrumb } from "@/components/catalog/breadcrumb"
import { BuyBox } from "@/components/catalog/buy-box"
import { ProductFacts } from "@/components/catalog/product-facts"
import { ProductGallery, TextureScaleStrip } from "@/components/catalog/product-gallery"
import { RelatedProducts } from "@/components/catalog/related-products"
import { ReviewList } from "@/components/catalog/review-list"
import styles from "@/components/catalog/product-detail.module.css"
import { Container } from "@/components/primitives/container"
import { type RawSearchParams, isCatalogHandle } from "@/lib/catalog/filter-url"
import { loadProduct, loadProductDetail } from "@/lib/catalog/queries"

type ProductPageProps = Readonly<{
  params: Promise<{ handle: string }>
  searchParams: Promise<RawSearchParams>
}>

export async function generateMetadata({ params }: ProductPageProps): Promise<Metadata> {
  const { handle } = await params
  if (!isCatalogHandle(handle)) notFound()
  const product = await loadProductDetail(handle)
  return {
    title: product.title,
    description: `${product.title}، از برند ${product.brand.name}، با قیمت و موجودی فروشگاه.`,
    alternates: { canonical: `/products/${product.handle}` },
  }
}

// No loading.tsx: streaming a fallback would hide the page from visitors without
// JavaScript, as it did on the catalog listings in Task 9.
export default async function ProductPage({ params, searchParams }: ProductPageProps) {
  const { handle } = await params
  if (!isCatalogHandle(handle)) notFound()
  const { product, selected } = await loadProduct(handle, await searchParams)
  const gallery = product.gallery.length ? product.gallery : [product.primaryImage]

  return (
    <Container className={styles.page}>
      <Breadcrumb
        items={[
          { label: "فروشگاه", href: "/shop" },
          { label: product.brand.name, href: `/brands/${product.brand.handle}` },
          { label: product.title },
        ]}
      />
      <div className={styles.top}>
        <div className={styles.media}>
          <ProductGallery images={gallery} title={product.title} />
        </div>
        <BuyBox headClassName={styles.headArea} className={styles.buyArea} product={product} selected={selected} />
        <div className={styles.stripArea}>
          <TextureScaleStrip items={product.textureScale} title={product.title} />
        </div>
      </div>
      <ProductFacts facts={product.facts} />
      <ReviewList reviews={product.reviews} />
      <RelatedProducts related={product.related} />
    </Container>
  )
}
