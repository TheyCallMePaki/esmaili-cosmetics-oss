export type RelatedProductCandidate = Readonly<{
  id: string
  brandId: string | null
  purposeIds: readonly string[]
  isPublished: boolean
  isAvailable: boolean
  rank: number
}>

export type RelatedProductSelection<
  Candidate extends RelatedProductCandidate = RelatedProductCandidate,
> = Readonly<{
  samePurpose: readonly Candidate[]
  sameBrand: Candidate | null
}>

type SelectRelatedProductsInput<
  Candidate extends RelatedProductCandidate = RelatedProductCandidate,
> = Readonly<{
  currentProductId: string
  currentBrandId: string | null
  currentPurposeIds: readonly string[]
  candidates: readonly Candidate[]
}>

const byStableRank = <Candidate extends RelatedProductCandidate>(
  left: Candidate,
  right: Candidate,
) => left.rank - right.rank || left.id.localeCompare(right.id, "en")

export const selectRelatedProducts = <Candidate extends RelatedProductCandidate>(
  input: SelectRelatedProductsInput<Candidate>,
): RelatedProductSelection<Candidate> => {
  const purposes = new Set(input.currentPurposeIds)
  const seenCandidateIds = new Set<string>()
  const eligible = input.candidates
    .filter(
      (candidate) =>
        candidate.id !== input.currentProductId &&
        candidate.isPublished &&
        candidate.isAvailable,
    )
    .slice()
    .sort(byStableRank)
    .filter((candidate) => {
      if (seenCandidateIds.has(candidate.id)) return false
      seenCandidateIds.add(candidate.id)
      return true
    })

  const samePurpose = eligible
    .filter((candidate) => candidate.purposeIds.some((id) => purposes.has(id)))
    .slice(0, 2)
  const selectedIds = new Set(samePurpose.map((candidate) => candidate.id))
  const sameBrand =
    input.currentBrandId == null
      ? null
      : eligible.find(
          (candidate) =>
            !selectedIds.has(candidate.id) &&
            candidate.brandId === input.currentBrandId,
        ) ?? null

  return { samePurpose, sameBrand }
}
