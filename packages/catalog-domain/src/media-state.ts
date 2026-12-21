import type { MediaState } from "./contracts"

export type MediaTransitionContext = Readonly<{
  reviewerId?: string
  approvedAt?: string
  rejectionReason?: string
}>

const forwardTransitions: Readonly<Record<Exclude<MediaState, "approved">, MediaState>> = {
  missing: "source_recorded",
  source_recorded: "editing",
  editing: "review",
  review: "approved",
}

export const nextMediaState = (
  current: MediaState,
  requested: MediaState,
  context: MediaTransitionContext = {},
): MediaState => {
  const isReviewRejection = current === "review" && requested === "editing"
  const isForward = current !== "approved" && forwardTransitions[current] === requested

  if (!isReviewRejection && !isForward) {
    throw new Error(`Invalid media transition from ${current} to ${requested}`)
  }

  if (isReviewRejection && !context.rejectionReason?.trim()) {
    throw new Error("A rejection reason is required when media returns to editing")
  }

  if (current === "review" && requested === "approved") {
    if (!context.reviewerId?.trim()) {
      throw new Error("A reviewer identity is required to approve media")
    }
    if (!context.approvedAt || Number.isNaN(Date.parse(context.approvedAt))) {
      throw new Error("A valid approval timestamp is required to approve media")
    }
  }

  return requested
}
