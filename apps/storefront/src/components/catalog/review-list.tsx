import type { CatalogReviewDto } from "@esmaili/catalog-domain"
import { formatPersianDate } from "@/lib/catalog/format"
import styles from "./product-detail.module.css"

const VERIFICATION_LABELS: Readonly<Record<CatalogReviewDto["verification"], string>> = {
  verified_purchase: "خرید تأییدشده",
  unverified: "خرید تأییدنشده",
}

// Design map M13: approved reviews only, each with its date and purchase state in
// words, and at most one indented store reply. No stars, count, or form in Phase 2.
export function ReviewList({ reviews }: Readonly<{ reviews: readonly CatalogReviewDto[] }>) {
  return (
    <section className={styles.section} aria-labelledby="product-reviews-title">
      <h2 className={styles.sectionTitle} id="product-reviews-title">نظرها</h2>
      {reviews.length ? (
        <ol className={styles.reviews}>
          {reviews.map((review) => (
            <li key={review.id}>
              <article className={styles.review}>
                <p className={styles.reviewMeta}>
                  <bdi className={styles.reviewName}>{review.displayName}</bdi>
                  <time dateTime={review.createdAt}>{formatPersianDate(review.createdAt)}</time>
                  <span data-verification={review.verification}>{VERIFICATION_LABELS[review.verification]}</span>
                </p>
                <p className={styles.reviewText}>{review.text}</p>
                {review.officialReply ? (
                  <div className={styles.reply} role="group" aria-label="پاسخ فروشگاه">
                    <p className={styles.replyMeta}>
                      <span className={styles.replyLabel}>پاسخ فروشگاه</span>
                      <time dateTime={review.officialReply.createdAt}>
                        {formatPersianDate(review.officialReply.createdAt)}
                      </time>
                    </p>
                    <p className={styles.reviewText}>{review.officialReply.text}</p>
                  </div>
                ) : null}
              </article>
            </li>
          ))}
        </ol>
      ) : (
        <p className={styles.sectionNote}>هنوز نظری برای این محصول ثبت نشده است.</p>
      )}
    </section>
  )
}
