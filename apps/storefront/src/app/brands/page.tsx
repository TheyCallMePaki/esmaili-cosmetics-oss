import { TaxonomyDirectory } from "@/components/catalog/taxonomy-directory"
import { loadTaxonomy } from "@/lib/catalog/queries"

// Read live on every request: nothing here may be prerendered at build time, when
// no catalog backend is reachable.
export const dynamic = "force-dynamic"

export const metadata = {
  title: "برندها",
  description: "برندهایی که محصول موجود در فروشگاه دارند.",
  alternates: { canonical: "/brands" },
}

export default async function BrandsPage() {
  return (
    <TaxonomyDirectory
      title="برندها"
      basePath="/brands"
      entries={await loadTaxonomy("brands")}
      emptyMessage="هنوز برندی با محصول موجود ثبت نشده است."
    />
  )
}
