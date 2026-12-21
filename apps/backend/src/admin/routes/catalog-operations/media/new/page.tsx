import { Button } from "@medusajs/ui"
import { Link, useNavigate } from "react-router-dom"
import { MediaUpload } from "../../../../components/media-upload"

const MediaUploadPage = () => {
  const navigate = useNavigate()
  return (
    <MediaUpload
      onCreated={(assetId) =>
        navigate(`/catalog-operations/media/${encodeURIComponent(assetId)}`)
      }
      actions={
        <Button asChild size="small" variant="secondary">
          <Link to="/catalog-operations/media">فهرست تصویرها</Link>
        </Button>
      }
    />
  )
}

export default MediaUploadPage
