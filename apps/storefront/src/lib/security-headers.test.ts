import { describe, expect, it } from "vitest"
import { getSecurityHeaders } from "./security-headers"

describe("getSecurityHeaders", () => {
  it("keeps CSP report-only and HSTS out of development", () => {
    const headers = getSecurityHeaders({
      isProduction: false,
      backendOrigin: "http://localhost:9000",
    })

    expect(headers.some((header) => header.key === "Content-Security-Policy-Report-Only")).toBe(true)
    expect(headers.some((header) => header.key === "Strict-Transport-Security")).toBe(false)
  })

  it("uses only short, reversible HSTS in production", () => {
    const headers = getSecurityHeaders({
      isProduction: true,
      backendOrigin: "https://api.example.test",
    })

    expect(headers).toContainEqual({ key: "Strict-Transport-Security", value: "max-age=300" })
    expect(headers.map((header) => header.value).join(";")).not.toMatch(/includeSubDomains|preload/)
  })

  it("allows catalog images only from this site and the backend media origin", () => {
    const headers = getSecurityHeaders({ isProduction: true, backendOrigin: "https://api.example.test" })
    const csp = headers.find((header) => header.key === "Content-Security-Policy-Report-Only")?.value ?? ""
    expect(csp).toContain("img-src 'self' blob: data: https://api.example.test;")
  })
})
