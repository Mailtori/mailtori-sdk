import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFile, mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, resolve } from "node:path";
import test from "node:test";

async function repoFixture(t, fakeTypeDoc) {
  const root = await mkdtemp(resolve(tmpdir(), "mailtori-build-"));
  t.after(() => rm(root, { recursive: true, force: true }));

  const scripts = resolve(root, "tools/docs/scripts");
  const typedoc = resolve(root, "tools/docs/node_modules/typedoc/bin/typedoc");
  await mkdir(scripts, { recursive: true });
  await mkdir(dirname(typedoc), { recursive: true });
  await writeFile(resolve(root, "typedoc.json"), '{"out":"docs"}');

  for (const name of ["build.mjs", "validate.mjs"]) {
    await copyFile(new URL("./" + name, import.meta.url), resolve(scripts, name));
  }

  await writeFile(typedoc, fakeTypeDoc);
  return { root, script: resolve(scripts, "build.mjs") };
}

function run({ root, script }, ...args) {
  return spawnSync(process.execPath, [script, ...args], {
    // Deliberately use a different working directory to verify that the script
    // locates the project relative to itself.
    cwd: dirname(root),
    encoding: "utf8",
  });
}

test("strict mode passes TypeDoc validation options and checks generated docs", async (t) => {
  const fixture = await repoFixture(t, `
    const fs = require("node:fs");
    fs.writeFileSync("invocation.json", JSON.stringify({ args: process.argv.slice(2), cwd: process.cwd() }));
    fs.mkdirSync("docs", { recursive: true });
    fs.writeFileSync("docs/index.html", '<h1 id="home">Docs</h1><a href="#home">Home</a>');
  `);

  const result = run(fixture, "--strict");
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Documentation validation passed/);

  const invocation = JSON.parse(await readFile(resolve(fixture.root, "invocation.json"), "utf8"));
  assert.equal(invocation.cwd, fixture.root);
  assert.deepEqual(invocation.args, [
    "--options",
    resolve(fixture.root, "typedoc.json"),
    "--validation.notDocumented",
    "--treatWarningsAsErrors",
  ]);
});

test("a failed TypeDoc process propagates its exit code without validating stale docs", async (t) => {
  const fixture = await repoFixture(t, "process.exit(7);");
  await mkdir(resolve(fixture.root, "docs"));
  await writeFile(resolve(fixture.root, "docs/index.html"), '<a href="missing.html">Stale link</a>');

  const result = run(fixture);
  assert.equal(result.status, 7);
  assert.match(result.stderr, /TypeDoc failed; skipping validation/);
  assert.doesNotMatch(result.stderr, /Missing page or asset/);
});

test("a successful TypeDoc build still fails when output links are broken", async (t) => {
  const fixture = await repoFixture(t, `
    const fs = require("node:fs");
    fs.mkdirSync("docs", { recursive: true });
    fs.writeFileSync("docs/index.html", '<a href="missing.html">Broken link</a>');
  `);

  const result = run(fixture);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Missing page or asset: missing\.html/);
});
