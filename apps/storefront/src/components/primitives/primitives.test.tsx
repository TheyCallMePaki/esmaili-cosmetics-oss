import { render, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"
import { Button } from "./button"
import { Container } from "./container"

describe("design-system primitives", () => {
  it("defaults Button to a safe button element", () => {
    render(<Button>ادامه</Button>)
    expect(screen.getByRole("button", { name: "ادامه" })).toHaveAttribute("type", "button")
  })

  it("preserves disabled semantics", () => {
    render(<Button disabled>ناموجود</Button>)
    expect(screen.getByRole("button", { name: "ناموجود" })).toBeDisabled()
  })

  it("renders Container with a stable layout hook", () => {
    render(<Container data-testid="container">content</Container>)
    expect(screen.getByTestId("container")).toHaveAttribute("data-layout", "container")
  })
})
