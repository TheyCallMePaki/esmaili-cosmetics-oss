const { TestEnvironment } = require("jest-environment-node")

// HTTP specs run in a Jest worker (see jest.config.js), and the worker sends
// each file's results to the parent as JSON. Jest copies a failed test's error
// into a plain object, so an axios error loses its toJSON and keeps request and
// response, which point at each other: the worker crashed, Jest retried the
// file four times and the failure itself never showed. Keep what the report
// needs: the request, the response body, the message and the stack.

const MAX_BODY_LENGTH = 1_000

const describeResponseBody = (data) => {
  if (data === undefined) return null
  try {
    const body = typeof data === "string" ? data : JSON.stringify(data)
    return body.length > MAX_BODY_LENGTH
      ? `${body.slice(0, MAX_BODY_LENGTH)}…`
      : body
  } catch {
    return "(unserializable response body)"
  }
}

const reportableError = (error) => {
  if (
    !error ||
    typeof error !== "object" ||
    !("request" in error || "response" in error)
  ) {
    return error
  }

  const name = typeof error.name === "string" ? error.name : "Error"
  const details = []
  const { method, url } = error.config ?? {}
  if (typeof url === "string") {
    details.push(`Request: ${String(method ?? "get").toUpperCase()} ${url}`)
  }
  const body = describeResponseBody(error.response?.data)
  if (body !== null) details.push(`Response body: ${body}`)

  const message = [String(error.message ?? ""), ...details].join("\n")
  const frames =
    typeof error.stack === "string"
      ? error.stack.split("\n").filter((line) => /^\s+at /u.test(line))
      : []
  const reportable = new Error(message)
  reportable.name = name
  reportable.stack = [`${name}: ${message}`, ...frames].join("\n")
  return reportable
}

class HttpTestEnvironment extends TestEnvironment {
  async handleTestEvent(event) {
    if (event.name !== "test_done") return
    event.test.errors = event.test.errors.map((entry) =>
      Array.isArray(entry)
        ? [reportableError(entry[0]), entry[1]]
        : reportableError(entry),
    )
  }
}

module.exports = HttpTestEnvironment
