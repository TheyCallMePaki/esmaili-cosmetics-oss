import { defineRouteConfig } from "@medusajs/admin-sdk"
import { MediaReviewList } from "../../../components/media-review"

const MediaReviewPage = () => <MediaReviewList />

export const config = defineRouteConfig({ label: "بررسی تصویرها" })

export default MediaReviewPage
