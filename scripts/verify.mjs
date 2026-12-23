import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const DIST = path.join(ROOT, 'dist');
const ENV = process.env.ENV === 'staging' ? 'staging' : 'production';
const BASE_PATH = (process.env.BASE_PATH || '').replace(/\/+$/, '');
const IS_STAGING = ENV === 'staging';

function walkHtml(dir) {
  let out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out = out.concat(walkHtml(full));
    else if (entry.name.endsWith('.html')) out.push(full);
  }
  return out;
}

const errors = [];
if (!fs.existsSync(DIST)) {
  console.error('dist/ folder not found. Run build first.');
  process.exit(1);
}

const htmlFiles = walkHtml(DIST).sort();
if (htmlFiles.length < 17) {
  errors.push(`Expected at least 17 HTML files (11 root + berita/index + 5 articles), found ${htmlFiles.length}`);
}

for (const file of htmlFiles) {
  const rel = path.relative(DIST, file);
  const content = fs.readFileSync(file, 'utf8');

  // Typo check
  if (content.includes('0546659549')) {
    errors.push(`[${rel}] Contains typo phone number 0546659549`);
  }

  // Unreplaced tokens
  if (/\{\{[a-zA-Z0-9_]+\}\}/.test(content)) {
    const matches = content.match(/\{\{[a-zA-Z0-9_]+\}\}/g);
    errors.push(`[${rel}] Unreplaced template tokens: ${[...new Set(matches)].join(', ')}`);
  }

  // Single <h1>
  const h1Count = (content.match(/<h1[\s>]/gi) || []).length;
  if (h1Count !== 1) {
    errors.push(`[${rel}] Expected exactly 1 <h1>, found ${h1Count}`);
  }

  // Required SEO/OG tags
  const required = [
    [/<title>[^<]+<\/title>/i, '<title>'],
    [/<meta\s+name="description"\s+content="[^"]+"/i, 'meta description'],
    [/<link\s+rel="canonical"\s+href="https?:\/\/[^"]+"/i, 'canonical URL'],
    [/<meta\s+property="og:title"\s+content="[^"]+"/i, 'og:title'],
    [/<meta\s+property="og:description"\s+content="[^"]+"/i, 'og:description'],
    [/<meta\s+property="og:image"\s+content="https?:\/\/[^"]+"/i, 'og:image'],
  ];
  for (const [re, label] of required) {
    if (!re.test(content)) {
      errors.push(`[${rel}] Missing ${label}`);
    }
  }

  // Staging vs Production invariants
  if (IS_STAGING) {
    if (!/<meta\s+name="robots"\s+content="noindex,\s*nofollow">/i.test(content)) {
      errors.push(`[${rel}] Staging build must contain noindex, nofollow`);
    }
    if (content.includes('G-6MXXCMYV94')) {
      errors.push(`[${rel}] Staging build must NOT load production GA4 ID`);
    }
  } else {
    if (/content="noindex/i.test(content)) {
      errors.push(`[${rel}] Production build must NOT contain noindex`);
    }
    if (!content.includes('G-6MXXCMYV94')) {
      errors.push(`[${rel}] Production build missing GA4 ID G-6MXXCMYV94`);
    }
  }

  // All <img> have non-empty alt
  for (const imgTag of content.match(/<img\b[^>]*>/gi) || []) {
    const altMatch = /\balt="([^"]*)"/i.exec(imgTag);
    if (!altMatch || altMatch[1].trim() === '') {
      errors.push(`[${rel}] Image missing non-empty alt: ${imgTag.slice(0, 90)}`);
    }
  }

  // Verify local href / src resolve inside dist/
  for (const m of content.matchAll(/\b(?:href|src)="([^"]+)"/gi)) {
    const rawUrl = m[1];
    if (
      rawUrl.startsWith('http://') ||
      rawUrl.startsWith('https://') ||
      rawUrl.startsWith('mailto:') ||
      rawUrl.startsWith('tel:') ||
      rawUrl.startsWith('#') ||
      rawUrl.startsWith('data:')
    ) {
      continue;
    }
    const cleanPath = rawUrl.split('#')[0].split('?')[0];
    if (!cleanPath) continue;

    let target;
    if (cleanPath.startsWith('/')) {
      let distRel = cleanPath;
      if (BASE_PATH && distRel.startsWith(BASE_PATH)) {
        distRel = distRel.slice(BASE_PATH.length);
      } else if (BASE_PATH) {
        errors.push(`[${rel}] Root-relative link missing BASE_PATH "${BASE_PATH}": ${rawUrl}`);
        continue;
      }
      distRel = distRel.replace(/^\/+/, '');
      target = path.join(DIST, distRel);
    } else {
      target = path.resolve(path.dirname(file), cleanPath);
    }
    const exists = fs.existsSync(target) || (path.relative(DIST, target) === '' && fs.existsSync(path.join(DIST, 'index.html')));
    if (!exists) {
      errors.push(`[${rel}] Broken local reference: ${rawUrl} (looked for ${path.relative(DIST, target)})`);
    }
  }
}

// Root artifacts checks
const robots = fs.readFileSync(path.join(DIST, 'robots.txt'), 'utf8');
const cnamePath = path.join(DIST, 'CNAME');
if (IS_STAGING) {
  if (!robots.includes('Disallow: /')) errors.push('Staging robots.txt must contain Disallow: /');
  if (fs.existsSync(cnamePath)) errors.push('Staging dist/ must NOT contain CNAME');
} else {
  if (!robots.includes('Allow: /')) errors.push('Production robots.txt must contain Allow: /');
  if (!fs.existsSync(cnamePath) || fs.readFileSync(cnamePath, 'utf8').trim() !== 'ktsa.edu.my') {
    errors.push('Production dist/CNAME must equal ktsa.edu.my');
  }
  const sitemap = fs.readFileSync(path.join(DIST, 'sitemap.xml'), 'utf8');
  if (!sitemap.includes('/berita/') || !sitemap.includes('pengajar.html') || !sitemap.includes('aduan.html')) {
    errors.push('Production sitemap.xml is missing expected new pages');
  }
}

if (errors.length > 0) {
  console.error(`\nVerification FAILED [${ENV}] with ${errors.length} issue(s):\n`);
  for (const err of errors) console.error('  ✗ ' + err);
  process.exit(1);
}

console.log(`Verification PASSED [${ENV}]: ${htmlFiles.length} HTML pages checked, 0 errors.`);
