import { readdir, readFile, stat } from "node:fs/promises";
import { dirname, extname, isAbsolute, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = fileURLToPath(new URL("../../../", import.meta.url));

// TypeDoc emits well-formed static HTML. This scanner intentionally validates
// local href/src references, not external URLs or JavaScript-created links.
const tagPattern = /<([a-z][\w:-]*)\b(?:[^>"']|"[^"]*"|'[^']*')*>/gi;
const attributePattern =
  /(?:^|\s)([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/g;

function decodeEntities(value) {
  const named = {
    amp: "&",
    quot: '"',
    apos: "'",
    lt: "<",
    gt: ">",
    nbsp: "\u00a0",
  };

  return value.replace(
    /&(#x[\da-f]+|#\d+|amp|quot|apos|lt|gt|nbsp);/gi,
    (match, entity) => {
      const key = entity.toLowerCase();

      if (key[0] !== "#") return named[key] ?? match;

      const hexadecimal = key.startsWith("#x");
      const point = Number.parseInt(key.slice(hexadecimal ? 2 : 1), hexadecimal ? 16 : 10);

      return Number.isInteger(point) && point >= 0 && point <= 0x10ffff
        ? String.fromCodePoint(point)
        : match;
    },
  );
}

function scanTags(markup) {
  // Ignore comments and raw script/style bodies, which can contain markup-like
  // text. Preserve the opening tags so their src/href attributes are checked.
  const html = markup
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/(<(script|style)\b[^>]*>)[\s\S]*?<\/\2\s*>/gi, "$1");

  return Array.from(html.matchAll(tagPattern), ([tag, name]) => {
    const attrs = new Map();

    for (const [, key, double, single, bare] of tag.matchAll(attributePattern)) {
      attrs.set(key.toLowerCase(), decodeEntities(double ?? single ?? bare));
    }

    return { name: name.toLowerCase(), attrs };
  });
}

async function listHtml(directory) {
  const files = [];

  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = resolve(directory, entry.name);

    if (entry.isDirectory()) files.push(...await listHtml(path));
    else if (entry.isFile() && extname(entry.name).toLowerCase() === ".html") files.push(path);
  }

  return files.sort();
}

async function fileInfo(path) {
  try {
    return await stat(path);
  } catch (error) {
    if (error?.code === "ENOENT" || error?.code === "ENOTDIR") return null;
    throw error;
  }
}

function within(root, path) {
  const rel = relative(root, path);
  return rel !== ".." && !rel.startsWith(".." + sep) && !isAbsolute(rel);
}

function isExternal(reference) {
  return /^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(reference);
}

function splitReference(reference) {
  const hashIndex = reference.indexOf("#");
  const beforeHash = hashIndex === -1 ? reference : reference.slice(0, hashIndex);
  const fragment = hashIndex === -1 ? "" : reference.slice(hashIndex + 1);
  const queryIndex = beforeHash.indexOf("?");
  const pathname = queryIndex === -1 ? beforeHash : beforeHash.slice(0, queryIndex);

  return {
    pathname: decodeURIComponent(pathname),
    fragment: decodeURIComponent(fragment),
  };
}

export async function validateDocs(outputDir) {
  const root = resolve(outputDir);
  const issues = [];
  let checkedLinks = 0;
  const output = await fileInfo(root);

  if (!output?.isDirectory()) {
    return { pages: 0, checkedLinks, issues: ["Missing documentation output directory: " + root] };
  }

  if (!(await fileInfo(resolve(root, "index.html")))?.isFile()) {
    issues.push("Missing documentation homepage: index.html");
  }

  const pages = await listHtml(root);
  const tagsCache = new Map();
  const anchorsCache = new Map();

  async function tagsFor(path) {
    if (!tagsCache.has(path)) {
      tagsCache.set(path, scanTags(await readFile(path, "utf8")));
    }
    return tagsCache.get(path);
  }

  async function anchorsFor(path) {
    if (!anchorsCache.has(path)) {
      const anchors = new Set();

      for (const { name, attrs } of await tagsFor(path)) {
        if (attrs.has("id")) anchors.add(attrs.get("id"));
        if (name === "a" && attrs.has("name")) anchors.add(attrs.get("name"));
      }

      anchorsCache.set(path, anchors);
    }

    return anchorsCache.get(path);
  }

  function report(page, reference, message) {
    issues.push(relative(root, page) + ": " + JSON.stringify(reference) + " — " + message);
  }

  for (const page of pages) {
    for (const { name, attrs } of await tagsFor(page)) {
      for (const attribute of ["href", "src", "xlink:href"]) {
        if (!attrs.has(attribute)) continue;

        const reference = attrs.get(attribute).trim();
        if (!reference || isExternal(reference)) continue;

        checkedLinks++;

        let sourcePath, fragment;

        try {
          ({ pathname: sourcePath, fragment } = splitReference(reference));
        } catch {
          report(page, reference, "Invalid percent-encoding.");
          continue;
        }

        // Site-root URLs refer to the generated root. Relative paths are based
        // on the current HTML file, including pages in subdirectories.
        let target = sourcePath
          ? resolve(sourcePath.startsWith("/") ? root : dirname(page), sourcePath.replace(/^\/+/, ""))
          : page;

        if (!within(root, target)) {
          report(page, reference, "Link escapes the documentation root.");
          continue;
        }

        let info = await fileInfo(target);

        // Support directory-style URLs served by a static index.html.
        if (info?.isDirectory()) {
          target = resolve(target, "index.html");
          info = await fileInfo(target);
        }

        if (!info?.isFile()) {
          report(page, reference, "Missing page or asset: " + relative(root, target));
          continue;
        }

        if (name === "a" && /\bmt-(?:button|guide-card)\b/.test(attrs.get("class") ?? "")
            && extname(target).toLowerCase() === ".md") {
          report(page, reference, "Homepage guide link points to raw Markdown instead of generated HTML.");
          continue;
        }

        const extension = extname(target).toLowerCase();

        if (fragment && [".html", ".htm", ".svg"].includes(extension)) {
          if (!(await anchorsFor(target)).has(fragment)) {
            report(page, reference, "Missing anchor: " + fragment);
          }
        }
      }
    }
  }

  return { pages: pages.length, checkedLinks, issues };
}

export function printValidation(result) {
  if (result.issues.length > 0) {
    console.error("\nDocumentation validation failed:");
    for (const issue of result.issues) console.error("  - " + issue);
    console.error("\n" + result.issues.length + " issue(s) found.");
    return false;
  }

  console.log(
    "\nDocumentation validation passed: " +
    result.pages + " HTML page(s), " + result.checkedLinks + " local reference(s) checked.",
  );
  return true;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const outputDir = process.argv[2] ? resolve(process.argv[2]) : resolve(repoRoot, "docs");
    const valid = printValidation(await validateDocs(outputDir));
    if (!valid) process.exitCode = 1;
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
  }
}
