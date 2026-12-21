import { ProfessionalCareNote } from "@/components/catalog/professional-care-note"
import { TaxonomyDirectory } from "@/components/catalog/taxonomy-directory"
import { loadTaxonomy } from "@/lib/catalog/queries"

// Read live on every request: nothing here may be prerendered at build time, when
// no catalog backend is reachable.
export const dynamic = "force-dynamic"

export const metadata = {
  title: "خرید بر اساس نیاز",
  description: "انتخاب محصول بر اساس نیاز پوست و مو؛ راهنمای خرید، نه تشخیص پزشکی.",
  alternates: { canonical: "/concerns" },
}

export default async function ConcernsPage() {
  return (
    <TaxonomyDirectory
      title="خرید بر اساس نیاز"
      basePath="/concerns"
      entries={await loadTaxonomy("concerns")}
      emptyMessage="هنوز نیازی با محصول موجود ثبت نشده است."
      note={<ProfessionalCareNote />}
    />
  )
}
