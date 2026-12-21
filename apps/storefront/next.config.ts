import type { NextConfig } from "next"
import { getSecurityHeaders } from "./src/lib/security-headers"

const backendUrl = process.env.NEXT_PUBLIC_MEDUSA_BACKEND_URL
if (!backendUrl) {
  throw new Error("Missing required environment variable: NEXT_PUBLIC_MEDUSA_BACKEND_URL")
}

const nextConfig: NextConfig = {
  agentRules: false,
  poweredByHeader: false,
  transpilePackages: ["@esmaili/store-config", "@esmaili/catalog-domain"],
  async headers() {
    return [
      {
        source: "/:path*",
        headers: getSecurityHeaders({
          isProduction: process.env.NODE_ENV === "production",
          backendOrigin: new URL(backendUrl).origin,
        }),
      },
    ]
  },
}

export default nextConfig
