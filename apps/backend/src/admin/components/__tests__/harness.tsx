import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { render } from "@testing-library/react"
import type { ReactElement } from "react"

// Shared jsdom harness for operator screen specs. jsdom has no fetch, so each
// spec routes requests through a fake that returns just what sdk.ts reads.

export type FakeResponse = { ok: boolean; status: number; json: () => Promise<unknown> }

export const respond = (status: number, body: unknown = {}): FakeResponse => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => body,
})

export type FetchCall = { url: string; method: string; body: unknown }

export const installFetch = (
  handler: (call: FetchCall) => FakeResponse | Promise<FakeResponse>,
) => {
  const calls: FetchCall[] = []
  const fetchMock = jest.fn(async (url: string, init: RequestInit = {}) => {
    const call = {
      url,
      method: init.method ?? "GET",
      body: typeof init.body === "string" ? JSON.parse(init.body) : init.body,
    }
    calls.push(call)
    return handler(call)
  })
  globalThis.fetch = fetchMock as unknown as typeof fetch
  return {
    calls,
    posts: () => calls.filter((call) => call.method === "POST"),
    gets: () => calls.filter((call) => call.method === "GET"),
  }
}

export const deferred = <T,>() => {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((done) => {
    resolve = done
  })
  return { promise, resolve }
}

export const renderScreen = (ui: ReactElement) => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>)
}
