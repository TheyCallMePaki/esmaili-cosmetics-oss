// Version numbers are assigned in order, so drafts are created one at a time.
export const PRICING_DRAFT_LOCK = "catalog-pricing:drafts"

// Activation, draft edits and discards change rule state one at a time, so an
// edit cannot land between an activation's preview and its transition.
export const PRICING_STATE_LOCK = "catalog-pricing:activation"
