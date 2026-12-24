import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, resolve } from "node:path";
import test from "node:test";
import { validateDocs } from "./validate.mjs";

async function fixture(t, files = {}) {
  const root = await mkdtemp(resolve(tmpdir(), "mailtori-docs-"));
  t.after(() => rm(root, { recursive: true, force: true }));

  for (const [name, content] of Object.entries(files)) {
    const path = resolve(root, name);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, content);
  }

  return root;
}

test("validates local pages, anchors, directory URLs, assets and SVG symbols", async (t) => {
  const root = await fixture(t, {
    "index.html": '<a href="guides/quick%20start.html#step%201">Start</a>'
      + '<link href="assets/custom.css?v=123">'
      + '<svg><use href="assets/icons.svg#icon-search"></use></svg>'
      + '<a href="/api/">API</a><a href="https://mailtori.dev">Site</a>'
      + '<a href="#top">Top</a><h1 id="top">Docs</h1>',
    "guides/quick start.html": '<h2 id="step 1">Setup</h2><a href="../index.html#top">Home</a>',
    "assets/custom.css": "body{}",
    "assets/icons.svg": '<svg><symbol id="icon-search"></symbol></svg>',
    "api/index.html": '<h1>API</h1><script src="../assets/main.js"></script>',
    "assets/main.js": "void 0;",
  });

  const result = await validateDocs(root);
  assert.equal(result.pages, 3);
  assert.equal(result.checkedLinks, 7);
  assert.deepEqual(result.issues, []);
});

test("reports missing files, missing anchors, invalid URLs and links outside the root", async (t) => {
  const root = await fixture(t, {
    "index.html": '<a href="missing.html">Missing</a><a href="#absent">Anchor</a>'
      + '<img src="assets/no.png"><a href="../outside.html">Outside</a>'
      + '<a href="%zz">Invalid</a>',
  });

  const result = await validateDocs(root);
  assert.equal(result.issues.length, 5);
  assert.match(result.issues.join("\n"), /Missing page or asset: missing\.html/);
  assert.match(result.issues.join("\n"), /Missing anchor: absent/);
  assert.match(result.issues.join("\n"), /assets[/\\]no\.png/);
  assert.match(result.issues.join("\n"), /escapes the documentation root/);
  assert.match(result.issues.join("\n"), /Invalid percent-encoding/);
});

test("reports unresolved homepage Markdown links even if a copy exists", async (t) => {
  const root = await fixture(t, {
    "index.html": '<a class="mt-button mt-button-primary" href="quickstart.md">Start</a>',
    "quickstart.md": "# Start",
  });

  const result = await validateDocs(root);
  assert.match(result.issues[0], /raw Markdown instead of generated HTML/);
});

test("ignores external schemes, HTML comments and markup-like script content", async (t) => {
  const root = await fixture(t, {
    "index.html": '<!-- <a href="missing.html">Comment</a> -->'
      + '<script>const sample = \'<img src="missing.png">\';</script>'
      + '<a href="mailto:hello@example.com">Mail</a>'
      + '<img src="data:image/png;base64,abc">'
      + '<a href="//example.com/docs">External</a>',
  });

  const result = await validateDocs(root);
  assert.equal(result.checkedLinks, 0);
  assert.deepEqual(result.issues, []);
});

test("decodes entity references in hrefs and anchor IDs", async (t) => {
  const root = await fixture(t, {
    "index.html": '<a href="#a&amp;b">Go</a><h2 id="a&#38;b">Anchor</h2>',
  });

  assert.deepEqual((await validateDocs(root)).issues, []);
});

test("rejects missing output and missing homepage", async (t) => {
  const root = await fixture(t);
  assert.match((await validateDocs(resolve(root, "missing"))).issues[0], /Missing documentation output directory/);
  assert.deepEqual((await validateDocs(root)).issues, ["Missing documentation homepage: index.html"]);
});
