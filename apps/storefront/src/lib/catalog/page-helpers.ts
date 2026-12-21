import type { Metadata } from "next"
import { notFound } from "next/navigation"
import type { CatalogTaxonomyKind } from "./client"
import {
  type CatalogFacetKey,
  type CatalogUrlMode,
  type RawSearchParams,
  isCatalogHandle,
  parseCatalogUrl,
  serializeCatalogUrl,
} from "./filter-url"
import { loadTaxonomyEntry } from "./queries"

export type ListingPageProps = Readonly<{ searchParams: Promise<RawSearchParams> }>
export type TaxonomyPageProps = Readonly<{
  params: Promise<{ handle: string }>
  searchParams: Promise<RawSearchParams>
}>

// A malformed handle never reaches the backend; an unknown one is a 404.
export const resolveTaxonomyEntry = async (kind: CatalogTaxonomyKind, params: TaxonomyPageProps["params"]) => {
  const { handle } = await params
  if (!isCatalogHandle(handle)) notFound()
  const entry = await loadTaxonomyEntry(kind, handle)
  if (!entry) notFound()
  return entry
}

type ListingMetadataInput = Readonly<{
  title: string
  description: string
  basePath: string
  raw: RawSearchParams
  mode: CatalogUrlMode
  locked?: CatalogFacetKey
  indexable?: boolean
}>

// Only the plain listing is an indexable landing page; filtered, sorted, paged,
// and grid variants point search engines back to it.
export const listingMetadata = ({
  title,
  description,
  basePath,
  raw,
  mode,
  locked,
  indexable = true,
}: ListingMetadataInput): Metadata => {
  const plain = serializeCatalogUrl(parseCatalogUrl(raw, mode, locked), mode) === ""
  return {
    title,
    description,
    alternates: { canonical: basePath },
    robots: { index: indexable && plain, follow: true },
  }
}
