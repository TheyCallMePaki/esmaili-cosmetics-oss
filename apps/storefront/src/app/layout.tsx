import "@fontsource-variable/vazirmatn"
import { storeConfig } from "@esmaili/store-config"
import type { Metadata } from "next"
import type { ReactNode } from "react"
import { SiteShell } from "@/components/site-shell/site-shell"
import "./globals.css"

export const metadata: Metadata = {
  title: {
    default: storeConfig.identity.workingName,
    template: `%s | ${storeConfig.identity.workingName}`,
  },
  description: "فروشگاه آنلاین محصولات آرایشی و مراقبتی با امکان تحویل حضوری و ارسال در تهران.",
}

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang={storeConfig.locale.language} dir={storeConfig.locale.direction}>
      <body><SiteShell>{children}</SiteShell></body>
    </html>
  )
}
