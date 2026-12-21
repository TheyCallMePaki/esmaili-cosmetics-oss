import type { CatalogFacetValueDto } from "@esmaili/catalog-domain"
import Link from "next/link"
import type { ReactNode } from "react"
import { Container } from "@/components/primitives/container"
import { formatNumber } from "@/lib/catalog/format"
import { Breadcrumb } from "./breadcrumb"
import styles from "./listing.module.css"

type TaxonomyDirectoryProps = Readonly<{
  title: string
  basePath: string
  entries: readonly CatalogFacetValueDto[]
  emptyMessage: string
  note?: ReactNode
}>

export function TaxonomyDirectory({ title, basePath, entries, emptyMessage, note }: TaxonomyDirectoryProps) {
  return (
    <Container className={styles.page}>
      <Breadcrumb items={[{ href: "/", label: "خانه" }, { label: title }]} />
      <div className={styles.head}>
        <h1>{title}</h1>
      </div>
      {note ? <div className={styles.note}>{note}</div> : null}
      {entries.length ? (
        <ul className={styles.directory} aria-label={title}>
          {entries.map((entry) => (
            <li key={entry.handle}>
              <Link href={`${basePath}/${entry.handle}`}>
                <span dir="auto">{entry.name}</span>{" "}
                <span className={styles.directoryCount}>({formatNumber(entry.count)} محصول)</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className={styles.empty} role="status">{emptyMessage}</p>
      )}
    </Container>
  )
}
