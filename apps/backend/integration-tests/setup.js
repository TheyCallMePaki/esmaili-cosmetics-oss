const { MetadataStorage } = require("@medusajs/framework/mikro-orm/core")
const { integrationEnv } = require("./env")

MetadataStorage.clear()

Object.assign(process.env, integrationEnv(process.env))
