export interface MediaStoragePort {
  put(key: string, bytes: Buffer): Promise<void>
  read(key: string): Promise<Buffer>
  delete(key: string): Promise<void>
  exists(key: string): Promise<boolean>
}

export type MediaStorageDriver = "filesystem"

export type MediaStorageEnvironment = Readonly<{
  nodeEnv: string
  driver: MediaStorageDriver
  mediaServingEnabled: boolean
}>
