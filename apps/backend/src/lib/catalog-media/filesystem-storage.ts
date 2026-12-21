import {
  lstat,
  mkdir,
  readFile,
  realpath,
  unlink,
  writeFile,
} from "node:fs/promises"
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path"
import { MedusaError } from "@medusajs/framework/utils"
import type {
  MediaStorageEnvironment,
  MediaStoragePort,
} from "./storage-port"

const STORAGE_KEY_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._/-]*$/u
const MAX_STORAGE_KEY_LENGTH = 512

const storageError = (
  message: string,
  type = MedusaError.Types.INVALID_DATA,
) => new MedusaError(type, message)

const isMissingFileError = (error: unknown): error is NodeJS.ErrnoException =>
  typeof error === "object" &&
  error !== null &&
  "code" in error &&
  error.code === "ENOENT"

const assertInsideRoot = (root: string, candidate: string) => {
  const pathFromRoot = relative(root, candidate)
  if (
    pathFromRoot === "" ||
    pathFromRoot === ".." ||
    pathFromRoot.startsWith(`..${sep}`) ||
    isAbsolute(pathFromRoot)
  ) {
    throw storageError(
      "Catalog media path resolved outside the configured storage root",
    )
  }
}

export const assertSafeMediaStorageKey = (key: string) => {
  if (
    !key ||
    key.length > MAX_STORAGE_KEY_LENGTH ||
    isAbsolute(key) ||
    key.includes("\\") ||
    key.includes("%") ||
    key.includes("//") ||
    !STORAGE_KEY_PATTERN.test(key)
  ) {
    throw storageError("Invalid catalog media storage key")
  }

  const segments = key.split("/")
  if (
    segments.length < 2 ||
    segments.some((segment) => !segment || segment === "." || segment === "..")
  ) {
    throw storageError("Invalid catalog media storage key")
  }
}

export const assertMediaStorageEnvironment = (
  environment: MediaStorageEnvironment,
) => {
  if (
    environment.nodeEnv === "production" &&
    environment.mediaServingEnabled &&
    environment.driver === "filesystem"
  ) {
    throw storageError(
      "Production media serving cannot use the development filesystem adapter",
      MedusaError.Types.NOT_ALLOWED,
    )
  }
}

export const readMediaStorageEnvironment = (
  environment: NodeJS.ProcessEnv = process.env,
): MediaStorageEnvironment => {
  const driver = environment.MEDIA_STORAGE_DRIVER ?? "filesystem"
  if (driver !== "filesystem") {
    throw storageError(
      `Unsupported catalog media storage driver: ${driver}`,
      MedusaError.Types.NOT_ALLOWED,
    )
  }

  const servingValue = environment.MEDIA_SERVING_ENABLED ?? "false"
  if (servingValue !== "true" && servingValue !== "false") {
    throw storageError("MEDIA_SERVING_ENABLED must be exactly true or false")
  }

  return {
    nodeEnv: environment.NODE_ENV ?? "development",
    driver,
    mediaServingEnabled: servingValue === "true",
  }
}

export class FilesystemMediaStorage implements MediaStoragePort {
  private readonly configuredRoot: string

  constructor(rootDirectory: string) {
    if (!rootDirectory.trim()) {
      throw storageError(
        "Catalog media filesystem storage requires a root directory",
      )
    }
    this.configuredRoot = resolve(rootDirectory)
  }

  private async root() {
    await mkdir(this.configuredRoot, { recursive: true })
    const root = await realpath(this.configuredRoot)
    const details = await lstat(root)
    if (!details.isDirectory() || details.isSymbolicLink()) {
      throw storageError(
        "Catalog media storage root must be a real directory",
        MedusaError.Types.UNEXPECTED_STATE,
      )
    }
    return root
  }

  private async resolveFile(key: string, createParents: boolean) {
    assertSafeMediaStorageKey(key)
    const root = await this.root()
    const segments = key.split("/")
    let current = root

    for (const segment of segments.slice(0, -1)) {
      const next = join(current, segment)
      assertInsideRoot(root, next)
      try {
        const details = await lstat(next)
        if (!details.isDirectory() || details.isSymbolicLink()) {
          throw storageError(
            "Catalog media storage parent resolves outside the safe directory boundary",
            MedusaError.Types.UNEXPECTED_STATE,
          )
        }
      } catch (error) {
        if (!isMissingFileError(error) || !createParents) throw error
        await mkdir(next)
      }

      const resolvedParent = await realpath(next)
      assertInsideRoot(root, resolvedParent)
      current = resolvedParent
    }

    const candidate = join(current, segments.at(-1)!)
    assertInsideRoot(root, candidate)
    if (dirname(candidate) !== current) {
      throw storageError("Catalog media storage key escaped its resolved parent")
    }
    return candidate
  }

  async put(key: string, bytes: Buffer) {
    if (!Buffer.isBuffer(bytes) || bytes.length === 0) {
      throw storageError("Catalog media storage refuses empty or non-buffer data")
    }
    const destination = await this.resolveFile(key, true)

    try {
      const details = await lstat(destination)
      if (!details.isFile() || details.isSymbolicLink()) {
        throw storageError(
          "Catalog media destination must be a regular file",
          MedusaError.Types.UNEXPECTED_STATE,
        )
      }
      const existing = await readFile(destination)
      if (!existing.equals(bytes)) {
        throw storageError(
          "Catalog media storage key already contains different bytes",
          MedusaError.Types.CONFLICT,
        )
      }
      return
    } catch (error) {
      if (!isMissingFileError(error)) throw error
    }

    try {
      await writeFile(destination, bytes, { flag: "wx", mode: 0o600 })
    } catch (error) {
      if (!(error instanceof Error && "code" in error && error.code === "EEXIST")) {
        throw error
      }
      const existing = await this.read(key)
      if (!existing.equals(bytes)) {
        throw storageError(
          "Catalog media storage key raced with different bytes",
          MedusaError.Types.CONFLICT,
        )
      }
    }
  }

  async read(key: string) {
    const source = await this.resolveFile(key, false)
    const details = await lstat(source)
    if (!details.isFile() || details.isSymbolicLink()) {
      throw storageError(
        "Catalog media source must be a regular file",
        MedusaError.Types.UNEXPECTED_STATE,
      )
    }
    return readFile(source)
  }

  async delete(key: string) {
    let target: string
    try {
      target = await this.resolveFile(key, false)
      const details = await lstat(target)
      if (!details.isFile() || details.isSymbolicLink()) {
        throw storageError(
          "Catalog media delete target must be a regular file",
          MedusaError.Types.UNEXPECTED_STATE,
        )
      }
    } catch (error) {
      if (isMissingFileError(error)) return
      throw error
    }
    await unlink(target)
  }

  async exists(key: string) {
    try {
      const target = await this.resolveFile(key, false)
      const details = await lstat(target)
      if (details.isSymbolicLink()) {
        throw storageError(
          "Catalog media storage refuses symbolic-link files",
          MedusaError.Types.UNEXPECTED_STATE,
        )
      }
      return details.isFile()
    } catch (error) {
      if (isMissingFileError(error)) return false
      throw error
    }
  }
}

export const createFilesystemMediaStorageFromEnvironment = (
  environment: NodeJS.ProcessEnv = process.env,
) => {
  const settings = readMediaStorageEnvironment(environment)
  assertMediaStorageEnvironment(settings)
  if (settings.nodeEnv === "production") {
    throw storageError(
      "Catalog media processing cannot use filesystem storage in production",
      MedusaError.Types.NOT_ALLOWED,
    )
  }
  const root =
    environment.MEDIA_FILESYSTEM_ROOT ??
    resolve(process.cwd(), ".medusa", "catalog-media")
  return new FilesystemMediaStorage(root)
}
