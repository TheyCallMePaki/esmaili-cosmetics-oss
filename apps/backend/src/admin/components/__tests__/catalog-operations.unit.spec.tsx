/** @jest-environment jsdom */
import { render, screen } from "@testing-library/react"
import { MemoryRouter } from "react-router-dom"
import { config as groupConfig } from "../../routes/catalog-operations/page"
import { config as mediaConfig } from "../../routes/catalog-operations/media/page"
import { config as reviewsConfig } from "../../routes/catalog-operations/reviews/page"
import * as mediaDetailPage from "../../routes/catalog-operations/media/[id]/page"
import * as mediaUploadPage from "../../routes/catalog-operations/media/new/page"
import { CatalogOperationsIndex } from "../catalog-operations"

describe("catalog operations group", () => {
  it("puts the operator screens in one Persian sidebar group", () => {
    expect(groupConfig.label).toBe("عملیات کاتالوگ")
    expect(mediaConfig.label).toBe("بررسی تصویرها")
    expect(reviewsConfig.label).toBe("بررسی دیدگاه‌ها")
  })

  it("keeps detail and upload pages out of the sidebar", () => {
    expect("config" in mediaDetailPage).toBe(false)
    expect("config" in mediaUploadPage).toBe(false)
  })

  it("links each screen from the group page, right to left", () => {
    const { container } = render(
      <MemoryRouter>
        <CatalogOperationsIndex />
      </MemoryRouter>,
    )

    expect(container.querySelector("[dir]")?.getAttribute("dir")).toBe("rtl")
    expect(container.querySelector("[lang]")?.getAttribute("lang")).toBe("fa")
    expect(screen.getByRole("link", { name: /بررسی تصویرها/ }).getAttribute("href")).toBe(
      "/catalog-operations/media",
    )
    expect(screen.getByRole("link", { name: /بررسی دیدگاه‌ها/ }).getAttribute("href")).toBe(
      "/catalog-operations/reviews",
    )
  })
})
