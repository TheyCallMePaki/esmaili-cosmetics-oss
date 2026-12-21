type SecurityHeaderOptions = {
  isProduction: boolean
  backendOrigin: string
}

export function getSecurityHeaders({ isProduction, backendOrigin }: SecurityHeaderOptions) {
  const csp = [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline'" + (isProduction ? "" : " 'unsafe-eval'"),
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' blob: data: ${backendOrigin}`,
    "font-src 'self'",
    `connect-src 'self' ${backendOrigin}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ")

  return [
    { key: "Content-Security-Policy-Report-Only", value: csp },
    { key: "X-Frame-Options", value: "DENY" },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    {
      key: "Permissions-Policy",
      value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
    },
    { key: "X-Permitted-Cross-Domain-Policies", value: "none" },
    ...(isProduction ? [{ key: "Strict-Transport-Security", value: "max-age=300" }] : []),
  ]
}
