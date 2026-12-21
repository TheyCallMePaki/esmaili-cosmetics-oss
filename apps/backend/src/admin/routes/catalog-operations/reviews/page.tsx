import { defineRouteConfig } from "@medusajs/admin-sdk"
import { ReviewModeration } from "../../../components/review-moderation"

const ReviewModerationPage = () => <ReviewModeration />

export const config = defineRouteConfig({ label: "بررسی دیدگاه‌ها" })

export default ReviewModerationPage
