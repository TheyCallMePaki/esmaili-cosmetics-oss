declare const tomanBrand: unique symbol

export type Toman = number & { readonly [tomanBrand]: "Toman" }

const assertNonNegativeSafeInteger = (value: number, label: string): void => {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new RangeError(`${label} must be a non-negative safe integer`)
  }
}

export const asToman = (value: number): Toman => {
  assertNonNegativeSafeInteger(value, "Toman")
  return value as Toman
}

export const tomanToIrr = (value: Toman): number => {
  assertNonNegativeSafeInteger(value, "Toman")

  const irr = value * 10
  if (!Number.isSafeInteger(irr)) {
    throw new RangeError("IRR projection must remain a safe integer")
  }

  return irr
}

export const irrToToman = (value: number): Toman => {
  assertNonNegativeSafeInteger(value, "IRR")
  if (value % 10 !== 0) {
    throw new RangeError("IRR must be divisible by 10 to produce integer Toman")
  }

  return asToman(value / 10)
}
