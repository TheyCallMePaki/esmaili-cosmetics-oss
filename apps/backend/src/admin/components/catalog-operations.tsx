import { Container, Heading, Text } from "@medusajs/ui"
import { Link } from "react-router-dom"
import { OperatorPage } from "./operator-ui"

// A1: the «عملیات کاتالوگ» group page. Import and pricing join it in Task 11
// part 2.
const SCREENS = [
  {
    to: "/catalog-operations/media",
    title: "بررسی تصویرها",
    description: "منبع، اجازه، بسته‌بندی، پس‌زمینه و برش هر تصویر پیش از نمایش در فروشگاه.",
  },
  {
    to: "/catalog-operations/reviews",
    title: "بررسی دیدگاه‌ها",
    description: "پذیرش یا رد دیدگاه‌ها و یک پاسخ رسمی برای هر دیدگاه.",
  },
]

export const CatalogOperationsIndex = () => (
  <OperatorPage
    title="عملیات کاتالوگ"
    description="ابزارهای کارکنان برای آماده‌سازی کاتالوگ. این بخش ورود دومرحله‌ای می‌خواهد و هر تصمیم با نام شما در سابقه ثبت می‌شود."
  >
    <Container className="divide-y p-0">
      {SCREENS.map((screen) => (
        <Link
          key={screen.to}
          to={screen.to}
          className="hover:bg-ui-bg-base-hover focus-visible:shadow-borders-focus flex flex-col gap-y-1 px-6 py-4 outline-none"
        >
          <Heading level="h2">{screen.title}</Heading>
          <Text size="small" className="text-ui-fg-subtle">
            {screen.description}
          </Text>
        </Link>
      ))}
    </Container>
  </OperatorPage>
)
