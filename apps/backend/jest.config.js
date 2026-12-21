const { loadEnv } = require("@medusajs/utils");
loadEnv("test", process.cwd());

module.exports = {
  transform: {
    "^.+\\.[jt]s$": [
      "@swc/jest",
      {
        jsc: {
          parser: { syntax: "typescript", decorators: true },
        },
      },
    ],
    // Admin extension components. Their specs opt into jsdom per file.
    "^.+\\.tsx$": [
      "@swc/jest",
      {
        jsc: {
          parser: { syntax: "typescript", tsx: true },
          transform: { react: { runtime: "automatic" } },
        },
      },
    ],
  },
  testEnvironment: "node",
  moduleFileExtensions: ["js", "ts", "tsx", "json"],
  modulePathIgnorePatterns: ["dist/", "<rootDir>/.medusa/"],
  setupFiles: ["./integration-tests/setup.js", "./integration-tests/jsdom-setup.js"],
};

if (process.env.TEST_TYPE === "integration:http") {
  module.exports.testMatch = ["**/integration-tests/http/*.spec.[jt]s"];
  // Every HTTP spec boots Medusa and the heap grows about 130 MB per file, so
  // one in-band process ran out of memory on CI. Files still run one at a
  // time (--maxWorkers=1), in a worker restarted once it passes this limit.
  module.exports.workerIdleMemoryLimit = "1GB";
  // Workers report to the parent as JSON; this keeps HTTP failures readable.
  module.exports.testEnvironment = "<rootDir>/integration-tests/http-environment.js";
} else if (process.env.TEST_TYPE === "integration:modules") {
  module.exports.testMatch = ["**/src/modules/*/__tests__/**/*.[jt]s"];
} else if (process.env.TEST_TYPE === "unit") {
  module.exports.testMatch = ["**/src/**/__tests__/**/*.unit.spec.[jt]s?(x)"];
}
