#!/usr/bin/env node
/**
 * Lint <Constant name="..." /> usage against constants.js.
 *
 * The Constant component silently renders nothing when the name is unknown
 * (src/components/constant/index.js returns null), so a typo like
 * <Constant name="Fusion" /> deletes words from the published page with no
 * error anywhere. This script fails when a doc references a constant that
 * does not exist, so the mistake is caught in CI instead of by readers.
 *
 * Checks website/docs, website/snippets, and website/blog. Content inside
 * fenced code blocks and inline code spans is ignored: components are not
 * processed there by MDX, so an undefined name cannot eat text (that
 * literal-tag problem is a separate issue).
 *
 * Usage: node scripts/lint-constants.js
 * Exits 1 if any violations are found.
 */
const fs = require('fs');
const path = require('path');
const { CONSTANTS } = require('../constants.js');

const SCAN_DIRS = ['docs', 'snippets', 'blog'];
const CONSTANT_RE = /<Constant\b([^>]*?)\/?>/g;
const NAME_RE = /\bname\s*=\s*["']([^"']+)["']/;

/** Blank out fenced code blocks and inline code spans, preserving newlines
 * so violation line numbers stay accurate. */
function blankCode(content) {
  const preserveNewlines = (match) => match.replace(/[^\n]/g, ' ');
  return content
    .replace(/^(`{3,}|~{3,})[^\n]*\n[\s\S]*?^\1`*[^\n]*$/gm, preserveNewlines)
    .replace(/`[^`\n]*`/g, preserveNewlines);
}

function collectMarkdownFiles(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...collectMarkdownFiles(full));
    } else if (/\.mdx?$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

function lineOf(content, index) {
  let line = 1;
  for (let i = 0; i < index; i++) {
    if (content[i] === '\n') line += 1;
  }
  return line;
}

const websiteDir = path.resolve(__dirname, '..');
const violations = [];
let filesScanned = 0;
let usesChecked = 0;

for (const dirName of SCAN_DIRS) {
  const dir = path.join(websiteDir, dirName);
  if (!fs.existsSync(dir)) continue;
  for (const file of collectMarkdownFiles(dir)) {
    filesScanned += 1;
    const content = blankCode(fs.readFileSync(file, 'utf8'));
    for (const match of content.matchAll(CONSTANT_RE)) {
      usesChecked += 1;
      const nameMatch = match[1].match(NAME_RE);
      const relFile = path.relative(websiteDir, file);
      const line = lineOf(content, match.index);
      if (!nameMatch) {
        violations.push(`${relFile}:${line}  <Constant> without a literal name attribute`);
      } else if (!(nameMatch[1] in CONSTANTS)) {
        violations.push(`${relFile}:${line}  unknown constant "${nameMatch[1]}" (renders as nothing)`);
      }
    }
  }
}

if (violations.length > 0) {
  console.error(`lint-constants: ${violations.length} problem(s) found:\n`);
  for (const violation of violations) {
    console.error(`  ${violation}`);
  }
  console.error(
    `\nValid names are the keys of website/constants.js. An unknown name makes` +
    `\n<Constant /> render nothing, silently deleting the word from the page.`
  );
  process.exit(1);
}

console.log(
  `lint-constants: OK (${usesChecked} uses across ${filesScanned} files, ` +
  `${Object.keys(CONSTANTS).length} constants defined)`
);
