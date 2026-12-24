import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { printValidation, validateDocs } from "./validate.mjs";

const root = fileURLToPath(new URL("../../../", import.meta.url));
const configPath = resolve(root, "typedoc.json");
const typedoc = resolve(root, "tools/docs/node_modules/typedoc/bin/typedoc");

async function main() {
  const args = process.argv.slice(2);

  if (args.includes("--help")) {
    console.log("Usage: node tools/docs/scripts/build.mjs [--strict]");
    return 0;
  }

  if (args.some((argument) => argument !== "--strict")) {
    console.error("Unknown argument. Use --help.");
    return 1;
  }

  if (!existsSync(configPath) || !existsSync(typedoc)) {
    console.error("Missing TypeDoc config or docs dependencies.");
    console.error("From the repository root, run: (cd tools/docs && bun install --frozen-lockfile)");
    return 1;
  }

  const config = JSON.parse(readFileSync(configPath, "utf8"));
  const output = resolve(root, config.out ?? "docs");

  const typedocArgs = ["--options", configPath];

  if (args.includes("--strict")) {
    typedocArgs.push("--validation.notDocumented", "--treatWarningsAsErrors");
  }

  console.log("Building Mailtori documentation" + (args.includes("--strict") ? " (strict)" : "") + "…");

  const result = spawnSync(process.execPath, [typedoc, ...typedocArgs], {
    cwd: root,
    stdio: "inherit",
  });

  if (result.error) {
    console.error(result.error);
    return 1;
  }

  if (result.status !== 0) {
    console.error("TypeDoc failed; skipping validation of possibly incomplete or stale output.");
    return result.status ?? 1;
  }

  return printValidation(await validateDocs(output)) ? 0 : 1;
}

try {
  process.exitCode = await main();
} catch (error) {
  console.error(error);
  process.exitCode = 1;
}
