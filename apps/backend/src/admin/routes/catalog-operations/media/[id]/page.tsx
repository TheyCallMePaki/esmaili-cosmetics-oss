import { Button } from "@medusajs/ui"
import { Link, useParams } from "react-router-dom"
import { MediaReviewDetail } from "../../../../components/media-review"

const MediaDetailPage = () => {
  const { id } = useParams()
  return (
    <MediaReviewDetail
      id={id ?? ""}
      actions={
        <Button asChild size="small" variant="secondary">
          <Link to="/catalog-operations/media">فهرست تصویرها</Link>
        </Button>
      }
    />
  )
}

export default MediaDetailPage
