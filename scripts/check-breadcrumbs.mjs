import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const origin = 'https://www.lswebagency.com';

// Source-level guard for the literal/constant-based BreadcrumbList markup in Astro/MDX.
// Dynamic templates require an explicit rendered-HTML test; this is not a full Schema.org validator.
function inspect(source, path) {
  const errors = [];
  let lists = 0;
  const canonical = source.match(/^\s*canonical:\s*(['"])(.*?)\1\s*,?\s*$/m)?.[2];
  const expected = canonical?.startsWith('/') ? origin + canonical : canonical;
  const constants = new Map(
    [...source.matchAll(/\bconst\s+(\w+)\s*=\s*(['"])(https?:\/\/[^'"]+)\2\s*;/g)].map((m) => [m[1], m[3]])
  );
  for (const match of source.matchAll(/['"]@type['"]\s*:\s*['"]BreadcrumbList['"][\s\S]*?['"]?itemListElement['"]?\s*:\s*\[([^\]]*)\]/g)) {
    lists++;
    const list = match[1];
    const items = [...list.matchAll(/(?:['"]item['"]|\bitem)\s*:\s*(?:(['"])(.*?)\1|(\w+))/g)];
    const positions = [...list.matchAll(/(?:['"]position['"]|\bposition)\s*:\s*(\d+)/g)];
    if (items.length < 2 || items.length !== positions.length || positions.some((m, i) => Number(m[1]) !== i + 1)) {
      errors.push(path + ': malformed breadcrumb items/positions');
    }
    const urls = items.map((m) => m[2] ?? constants.get(m[3]));
    for (const url of urls) {
      let valid = false;
      try {
        const parsed = new URL(url);
        valid = parsed.origin === origin && parsed.href === url && !parsed.search && !parsed.hash &&
          (parsed.pathname === '/' || !parsed.pathname.endsWith('/'));
      } catch {
        // Relative or unresolved URL.
      }
      if (!valid) errors.push(path + ': invalid/noncanonical breadcrumb URL: ' + String(url));
    }
    if (expected && urls.at(-1) !== expected) {
      errors.push(path + ': final breadcrumb differs from canonical: ' + urls.at(-1) + ' != ' + expected);
    }
  }
  if (lists && expected && path.endsWith('.mdx')) {
    for (const m of source.matchAll(/['"]mainEntityOfPage['"]\s*:\s*\{[^}]*?['"]@id['"]\s*:\s*(['"])(.*?)\1/g)) {
      if (m[2] !== expected) errors.push(path + ': mainEntityOfPage differs from canonical: ' + m[2]);
    }
  }
  const declared = [...source.matchAll(/['"]@type['"]\s*:\s*['"]BreadcrumbList['"]/g)].length;
  if (declared !== lists) errors.push(path + ': unsupported BreadcrumbList expression; add a targeted rendered test');
  return { errors, lists };
}

// Positive and negative regression fixtures; these run before the source scan.
const fixture = "canonical: '/servizi/demo'\nconst PAGE_URL = 'https://www.lswebagency.com/servizi/demo';\n" +
  "'@type': 'BreadcrumbList', itemListElement: [{position:1,item:'https://www.lswebagency.com/servizi'},{position:2,item:PAGE_URL}]";
assert.deepEqual(inspect(fixture, 'fixture.astro').errors, []);
assert.ok(inspect(fixture.replace("item:'https://www.lswebagency.com/servizi'", "item:'/servizi'"), 'fixture.astro').errors.length);
assert.ok(inspect(fixture.replace("const PAGE_URL = 'https://www.lswebagency.com/servizi/demo'", "const PAGE_URL = 'https://www.lswebagency.com/servizi/old'"), 'fixture.astro').errors.length);
assert.ok(inspect(fixture.replace('position:2', 'position:3'), 'fixture.astro').errors.length);

function* walk(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) yield* walk(path);
    else if (entry.isFile() && /\.(astro|mdx|js|mjs|jsx|ts|tsx|json)$/.test(path)) yield path;
  }
}

const errors = [];
let lists = 0;
for (const path of walk('src')) {
  const result = inspect(readFileSync(path, 'utf8'), path);
  lists += result.lists;
  errors.push(...result.errors);
}
if (!lists) errors.push('No BreadcrumbList declarations found; check scanner coverage.');
if (errors.length) {
  console.error(errors.join('\n'));
  process.exitCode = 1;
} else {
  console.log('SEO breadcrumb guard: PASS (' + lists + ' lists; regression fixtures passed)');
}
