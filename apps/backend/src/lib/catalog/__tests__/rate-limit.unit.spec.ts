import { createCatalogPublicRateLimiter } from "../rate-limit"

const response = () => {
  const result = {
    statusCode: 200,
    headers: {} as Record<string, string>,
    body: undefined as unknown,
    setHeader(name: string, value: string) {
      this.headers[name] = value
      return this
    },
    status(code: number) {
      this.statusCode = code
      return this
    },
    json(body: unknown) {
      this.body = body
      return this
    },
  }
  return result
}

describe("public catalog rate limit", () => {
  it("limits one client without consuming another client's budget", () => {
    let now = 1_000
    const middleware = createCatalogPublicRateLimiter({
      limit: 2,
      windowMs: 60_000,
      now: () => now,
    })
    const nextA = jest.fn()
    middleware({ ip: "203.0.113.1" } as any, response() as any, nextA)
    middleware({ ip: "203.0.113.1" } as any, response() as any, nextA)

    const blocked = response()
    middleware({ ip: "203.0.113.1" } as any, blocked as any, nextA)
    const nextB = jest.fn()
    middleware({ ip: "203.0.113.2" } as any, response() as any, nextB)

    expect(nextA).toHaveBeenCalledTimes(2)
    expect(nextB).toHaveBeenCalledTimes(1)
    expect(blocked.statusCode).toBe(429)
    expect(blocked.headers["Retry-After"]).toBe("60")
    expect(blocked.body).toEqual({
      code: "rate_limit_exceeded",
      message: "Too many catalog requests. Please try again later.",
    })

    now += 60_000
    middleware({ ip: "203.0.113.1" } as any, response() as any, nextA)
    expect(nextA).toHaveBeenCalledTimes(3)
  })

  it("uses the direct socket address when Express has no resolved IP", () => {
    const middleware = createCatalogPublicRateLimiter({
      limit: 1,
      windowMs: 60_000,
      now: () => 1_000,
    })
    const request = {
      socket: { remoteAddress: "198.51.100.10" },
      headers: { "x-forwarded-for": "198.51.100.200" },
    }
    middleware(request as any, response() as any, jest.fn())
    const blocked = response()
    middleware(request as any, blocked as any, jest.fn())

    expect(blocked.statusCode).toBe(429)
  })
})
