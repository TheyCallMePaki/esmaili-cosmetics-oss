const MAX_SKU_CODE_POINTS = 80
const SUPPORTED_SKU = /^[\p{L}\p{N}._-]+$/u

export const normalizeSku = (input: string): string => {
  const normalized = input.normalize("NFKC").trim().toLocaleUpperCase("en-US")

  if (!normalized) {
    throw new TypeError("SKU cannot be empty")
  }

  if ([...normalized].length > MAX_SKU_CODE_POINTS) {
    throw new RangeError(`SKU cannot exceed ${MAX_SKU_CODE_POINTS} code points`)
  }

  if (/\s/u.test(normalized)) {
    throw new TypeError("SKU cannot contain whitespace")
  }

  if (!SUPPORTED_SKU.test(normalized)) {
    throw new TypeError("SKU contains an unsupported character")
  }

  return normalized
}
