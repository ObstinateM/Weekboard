// Writes the extension as the Raycast Store wants it: on its own, installed with npm, without the workspace.
// The parts of @weekboard/domain it uses are copied into src/domain.
// The Store screenshots only live there, in metadata, which is left alone.
// usage: node scripts/export-store.mjs <raycast/extensions checkout>/extensions/weekboard
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { dirname, join, relative, resolve } from "node:path"
import { fileURLToPath } from "node:url"

const DOMAIN_FILES = ["api", "days", "model", "parse", "today"]

const target = process.argv[2] && resolve(process.argv[2])
if (!target) throw new Error("usage: node scripts/export-store.mjs <target directory>")
const here = join(dirname(fileURLToPath(import.meta.url)), "..")
const domain = join(here, "../../packages/domain/src")

for (const entry of ["src", "assets", "README.md", "CHANGELOG.md", "LICENSE"]) {
  rmSync(join(target, entry), { recursive: true, force: true })
  if (existsSync(join(here, entry))) cpSync(join(here, entry), join(target, entry), { recursive: true })
}

const sources = readdirSync(join(target, "src"), { recursive: true }).filter((f) => /\.tsx?$/.test(f))
for (const file of sources) {
  const path = join(target, "src", file)
  const toDomain = relative(dirname(path), join(target, "src/domain"))
  writeFileSync(path, readFileSync(path, "utf8").replaceAll('"@weekboard/domain"', `"${toDomain.startsWith(".") ? toDomain : `./${toDomain}`}"`))
}

mkdirSync(join(target, "src/domain"))
for (const file of DOMAIN_FILES) cpSync(join(domain, `${file}.ts`), join(target, "src/domain", `${file}.ts`))
writeFileSync(join(target, "src/domain/index.ts"), DOMAIN_FILES.map((f) => `export * from "./${f}"\n`).join(""))

const { private: _, scripts: __, ...manifest } = JSON.parse(readFileSync(join(here, "package.json"), "utf8"))
const { "@weekboard/domain": ___, ...dependencies } = manifest.dependencies
const json = (value) => `${JSON.stringify(value, null, 2)}\n`
writeFileSync(
  join(target, "package.json"),
  json({
    ...manifest,
    name: "weekboard",
    dependencies,
    devDependencies: {
      "@raycast/eslint-config": "^2.2.0",
      "@types/node": manifest.devDependencies["@types/node"],
      "@types/react": manifest.devDependencies["@types/react"],
      eslint: "^10.0.0",
      prettier: "^3.0.0",
      typescript: "^6.0.0"
    },
    scripts: {
      build: "ray build",
      dev: "ray develop",
      "fix-lint": "ray lint --fix",
      lint: "ray lint",
      publish: "npx @raycast/api@latest publish"
    }
  })
)
writeFileSync(
  join(target, "tsconfig.json"),
  json({
    $schema: "https://json.schemastore.org/tsconfig",
    include: ["src/**/*", "raycast-env.d.ts"],
    compilerOptions: {
      target: "ES2023",
      lib: ["ES2023"],
      module: "ESNext",
      moduleResolution: "bundler",
      types: ["node"],
      jsx: "react-jsx",
      strict: true,
      noUncheckedIndexedAccess: true,
      isolatedModules: true,
      esModuleInterop: true,
      skipLibCheck: true,
      noEmit: true
    }
  })
)
writeFileSync(
  join(target, "eslint.config.js"),
  `const { defineConfig } = require("eslint/config");\nconst raycastConfig = require("@raycast/eslint-config");\n\nmodule.exports = defineConfig([...raycastConfig]);\n`
)
writeFileSync(join(target, ".prettierrc"), json({ printWidth: 120, singleQuote: false }))
writeFileSync(join(target, ".gitignore"), "/node_modules\n/dist\nraycast-env.d.ts\n.DS_Store\n")
console.log(`exported to ${target}\nnow run there: npm install && npm run fix-lint && npm run build`)
