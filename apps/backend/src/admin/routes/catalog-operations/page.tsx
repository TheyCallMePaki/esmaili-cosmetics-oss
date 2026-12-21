import { defineRouteConfig } from "@medusajs/admin-sdk"
import { CatalogOperationsIndex } from "../../components/catalog-operations"

const CatalogOperationsPage = () => <CatalogOperationsIndex />

export const config = defineRouteConfig({ label: "عملیات کاتالوگ" })

export default CatalogOperationsPage
