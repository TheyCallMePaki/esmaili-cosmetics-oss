import { mkdtemp, mkdir, rm, symlink } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import {
  assertMediaStorageEnvironment,
  FilesystemMediaStorage,
} from "../filesystem-storage"

describe("FilesystemMediaStorage", () => {
  const roots: string[] = []

  afterEach(async () => {
    await Promise.all(
      roots.splice(0).map((root) => rm(root, { recursive: true, force: true })),
    )
  })

  const temporaryRoot = async (prefix: string) => {
    const root = await mkdtemp(join(tmpdir(), prefix))
    roots.push(root)
    return root
  }

  it("writes and reads only beneath its configured root", async () => {
    const root = await temporaryRoot("esmaili-media-storage-")
    const storage = new FilesystemMediaStorage(root)
    const bytes = Buffer.from("reviewed derivative")

    await storage.put("catalog-media/asset_1/derivative.webp", bytes)

    await expect(
      storage.read("catalog-media/asset_1/derivative.webp"),
    ).resolves.toEqual(bytes)
    await expect(
      storage.exists("catalog-media/asset_1/derivative.webp"),
    ).resolves.toBe(true)
    await storage.delete("catalog-media/asset_1/derivative.webp")
    await expect(
      storage.exists("catalog-media/asset_1/derivative.webp"),
    ).resolves.toBe(false)
  })

  it.each([
    "../outside.webp",
    "/tmp/outside.webp",
    "catalog-media/../../outside.webp",
    "catalog-media\\..\\outside.webp",
    "catalog-media/%2e%2e/outside.webp",
  ])("rejects path traversal key %s", async (key) => {
    const root = await temporaryRoot("esmaili-media-traversal-")
    const storage = new FilesystemMediaStorage(root)

    await expect(storage.put(key, Buffer.from("blocked"))).rejects.toThrow(
      /storage key|outside/i,
    )
  })

  it("rejects a symlinked parent that escapes the configured root", async () => {
    const root = await temporaryRoot("esmaili-media-root-")
    const outside = await temporaryRoot("esmaili-media-outside-")
    await mkdir(join(root, "catalog-media"), { recursive: true })
    await symlink(outside, join(root, "catalog-media", "linked"))
    const storage = new FilesystemMediaStorage(root)

    await expect(
      storage.put("catalog-media/linked/escape.webp", Buffer.from("blocked")),
    ).rejects.toThrow(/outside/i)
  })

  it("refuses the development filesystem adapter for enabled production serving", () => {
    expect(() =>
      assertMediaStorageEnvironment({
        nodeEnv: "production",
        driver: "filesystem",
        mediaServingEnabled: true,
      }),
    ).toThrow(/production.*filesystem/i)

    expect(() =>
      assertMediaStorageEnvironment({
        nodeEnv: "development",
        driver: "filesystem",
        mediaServingEnabled: true,
      }),
    ).not.toThrow()
  })
})
