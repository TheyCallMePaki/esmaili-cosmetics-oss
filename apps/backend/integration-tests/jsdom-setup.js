// Admin component specs run in jsdom, which lacks the WHATWG text encoders
// react-router needs and the ResizeObserver Radix form controls call. Node's
// encoders and a no-op observer stand in; layout is not under test there.
if (typeof window !== "undefined") {
  const { TextDecoder, TextEncoder } = require("node:util")
  globalThis.TextEncoder ??= TextEncoder
  globalThis.TextDecoder ??= TextDecoder
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
}
