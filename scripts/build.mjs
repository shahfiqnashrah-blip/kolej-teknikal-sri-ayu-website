import fs from 'node:fs';
import path from 'node:path';
import { marked } from 'marked';

const ROOT = process.cwd();
const SRC = path.join(ROOT, 'src');
const CONTENT_BERITA = path.join(ROOT, 'content', 'berita');
const DIST = path.join(ROOT, 'dist');

const ENV = process.env.ENV === 'staging' ? 'staging' : 'production';
const BASE_PATH = (process.env.BASE_PATH || '').replace(/\/+$/, '');
const IS_STAGING = ENV === 'staging';

const config = JSON.parse(fs.readFileSync(path.join(ROOT, 'site.config.json'), 'utf8'));
const SITE_ORIGIN = IS_STAGING ? config.stagingUrl : config.prodUrl;

const read = (p) => fs.readFileSync(p, 'utf8');
const ensureDir = (d) => fs.mkdirSync(d, { recursive: true });
const write = (p, data) => {
  ensureDir(path.dirname(p));
  fs.writeFileSync(p, data, 'utf8');
};

function escapeHtml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatDateMs(iso) {
  const months = [
    'Januari', 'Februari', 'Mac', 'April', 'Mei', 'Jun',
    'Julai', 'Ogos', 'September', 'Oktober', 'November', 'Disember'
  ];
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
  if (!m) return iso || '';
  return `${parseInt(m[3], 10)} ${months[parseInt(m[2], 10) - 1]} ${m[1]}`;
}

function estimateReadTime(text) {
  const words = text.replace(/[#*_`>[\]()]/g, ' ').trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.ceil(words / 180));
}

function parseFrontmatter(raw) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(raw);
  if (!match) return { data: {}, body: raw };
  const fmText = match[1];
  const body = match[2].trim();
  const data = {};
  let currentKey = null;

  for (const line of fmText.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const arrMatch = /^-\s+(.*)$/.exec(trimmed);
    if (arrMatch && currentKey) {
      if (!Array.isArray(data[currentKey])) data[currentKey] = [];
      let val = arrMatch[1].trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      data[currentKey].push(val);
      continue;
    }
    const kvMatch = /^([A-Za-z0-9_]+):\s*(.*)$/.exec(line);
    if (kvMatch) {
      currentKey = kvMatch[1];
      let val = kvMatch[2].trim();
      if (val === '') {
        data[currentKey] = [];
      } else if (val === 'true') {
        data[currentKey] = true;
      } else if (val === 'false') {
        data[currentKey] = false;
      } else {
        if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
          val = val.slice(1, -1);
        }
        data[currentKey] = val;
      }
    }
  }
  return { data, body };
}

function replaceTokens(template, tokens) {
  let out = template;
  for (const [k, v] of Object.entries(tokens)) {
    out = out.replaceAll(`{{${k}}}`, v ?? '');
  }
  return out;
}

function copyDir(srcDir, destDir) {
  if (!fs.existsSync(srcDir)) return;
  ensureDir(destDir);
  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
    const s = path.join(srcDir, entry.name);
    const d = path.join(destDir, entry.name);
    if (entry.isDirectory()) {
      copyDir(s, d);
    } else {
      fs.copyFileSync(s, d);
    }
  }
}

function loadPartials() {
  return {
    head: read(path.join(SRC, 'partials', 'head.html')),
    stagingBanner: read(path.join(SRC, 'partials', 'staging-banner.html')),
    header: read(path.join(SRC, 'partials', 'header.html')),
    footer: read(path.join(SRC, 'partials', 'footer.html')),
    whatsappFab: read(path.join(SRC, 'partials', 'whatsapp-fab.html')),
  };
}

function getCommonTokens({ pageTitle, pageDescription, canonicalPath, ogType = 'website', ogImagePath = '/img/og/ktsa-og-default.jpg', activeNav = '', extraJsonLd = '' }) {
  const navKeys = ['utama', 'tentang', 'program', 'kampus', 'berita', 'hubungi'];
  const navTokens = {};
  for (const k of navKeys) {
    navTokens[`navActive_${k}`] = activeNav === k ? 'active' : '';
  }

  const canonicalUrl = `${SITE_ORIGIN}${canonicalPath}`;
  const ogImageUrl = ogImagePath.startsWith('http') ? ogImagePath : `${SITE_ORIGIN}${ogImagePath}`;

  const envHeadTags = IS_STAGING
    ? '<meta name="robots" content="noindex, nofollow">'
    : `<meta name="google-site-verification" content="${escapeHtml(config.googleSiteVerification)}">
<!-- Google tag (gtag.js) -->
<script async src="https://www.googletagmanager.com/gtag/js?id=${escapeHtml(config.ga4Id)}"></script>
<script>
  window.dataLayer = window.dataLayer || [];
  function gtag(){dataLayer.push(arguments);}
  gtag('js', new Date());
  gtag('config', '${escapeHtml(config.ga4Id)}');
</script>`;

  const waClean = (config.whatsapp?.number || '').replace(/\D/g, '');
  const whatsappHref = waClean
    ? `https://wa.me/${waClean}?text=${encodeURIComponent(config.whatsapp.prefillText || '')}`
    : `${BASE_PATH}${config.whatsapp?.fallbackPath || '/hubungi.html'}`;
  const whatsappTarget = waClean ? 'target="_blank" rel="noopener"' : '';
  const whatsappLabel = waClean ? 'WhatsApp KTSA sekarang' : 'Tanya kami mengenai pendaftaran KTSA';
  const whatsappShort = waClean ? 'WhatsApp Kami' : 'Tanya Kami';

  return {
    base: BASE_PATH,
    siteName: escapeHtml(config.name),
    siteShortName: escapeHtml(config.shortName),
    siteTagline: escapeHtml(config.tagline),
    prodUrl: config.prodUrl,
    phoneDisplay: escapeHtml(config.phoneDisplay),
    phoneHref: config.phoneHref,
    email: escapeHtml(config.email),
    address: escapeHtml(config.address),
    addressLinesHtml: config.addressLines.map(escapeHtml).join('<br>'),
    hours: escapeHtml(config.hours),
    socialFacebook: config.social.facebook,
    socialInstagram: config.social.instagram,
    socialTiktok: config.social.tiktok,
    enquiryEndpoint: config.enquiryEndpoint,
    aduanEnabled: config.aduan?.formEnabled ? 'true' : 'false',
    aduanEndpoint: config.aduan?.endpoint || '',
    aduanStatusNotice: escapeHtml(config.aduan?.statusNotice || ''),
    jpkCode: escapeHtml(config.accreditation?.jpkCode || ''),
    validityPeriod: escapeHtml(config.accreditation?.validityPeriod || ''),
    hrdCorpStatus: escapeHtml(config.accreditation?.hrdCorpStatus || ''),
    lastUpdated: escapeHtml(config.lastUpdated),
    pageTitle: escapeHtml(pageTitle),
    pageDescription: escapeHtml(pageDescription),
    canonicalUrl,
    ogType,
    ogImageUrl,
    envHeadTags,
    extraJsonLd,
    whatsappHref,
    whatsappTarget,
    whatsappLabel,
    whatsappShort,
    ...navTokens,
  };
}

function renderFullPage(partials, meta, bodyHtml) {
  const tokens = getCommonTokens(meta);
  const head = replaceTokens(partials.head, tokens);
  const banner = IS_STAGING ? replaceTokens(partials.stagingBanner, tokens) : '';
  const header = replaceTokens(partials.header, tokens);
  const footer = replaceTokens(partials.footer, tokens);
  const fab = config.whatsapp?.enabled ? replaceTokens(partials.whatsappFab, tokens) : '';
  const resolvedBody = replaceTokens(bodyHtml, tokens);

  return `${head}
<body class="${IS_STAGING ? 'is-staging' : 'is-production'}">
${banner}
${header}
<main id="main-content">
${resolvedBody}
</main>
${footer}
${fab}
<script src="${BASE_PATH}/js/main.js"></script>
</body>
</html>
`;
}

function buildNewsCard(article) {
  const draftBadge = IS_STAGING && Array.isArray(article.missingInfo) && article.missingInfo.length > 0
    ? '<span class="status-pill status-pill-amber">Draf — Perlu Lengkapkan Info</span>'
    : '';
  return `<article class="news-card" data-category="${escapeHtml(article.category)}" data-search="${escapeHtml((article.title + ' ' + article.excerpt + ' ' + article.category).toLowerCase())}">
  <a href="${BASE_PATH}/berita/${article.slug}.html" class="news-card-media">
    <img src="${BASE_PATH}${article.cover}" alt="${escapeHtml(article.coverAlt || article.title)}" loading="lazy" width="1200" height="675">
  </a>
  <div class="news-card-body">
    <div class="news-meta">
      <span class="news-cat">${escapeHtml(article.category)}</span>
      <time datetime="${escapeHtml(article.date)}">${escapeHtml(formatDateMs(article.date))}</time>
    </div>
    <h3><a href="${BASE_PATH}/berita/${article.slug}.html">${escapeHtml(article.title)}</a></h3>
    <p>${escapeHtml(article.excerpt)}</p>
    ${draftBadge}
    <a href="${BASE_PATH}/berita/${article.slug}.html" class="text-link">Baca Artikel <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg></a>
  </div>
</article>`;
}

function loadArticles() {
  if (!fs.existsSync(CONTENT_BERITA)) return [];
  const files = fs.readdirSync(CONTENT_BERITA).filter((f) => f.endsWith('.md'));
  const articles = [];

  for (const file of files) {
    const raw = read(path.join(CONTENT_BERITA, file));
    const { data, body } = parseFrontmatter(raw);
    const slug = data.slug || file.replace(/\.md$/, '');
    const html = marked.parse(body, { gfm: true, breaks: false });
    articles.push({
      ...data,
      slug,
      date: data.date || '2026-01-01',
      category: data.category || 'Hebahan',
      cover: data.cover || '/img/og/ktsa-og-default.jpg',
      coverAlt: data.coverAlt || data.title || 'Berita KTSA',
      author: data.author || 'Unit Komunikasi KTSA',
      excerpt: data.excerpt || '',
      missingInfo: Array.isArray(data.missingInfo) ? data.missingInfo : [],
      readTime: estimateReadTime(body),
      bodyHtml: html,
    });
  }

  articles.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  return articles;
}

function build() {
  fs.rmSync(DIST, { recursive: true, force: true });
  ensureDir(DIST);

  // Copy static assets
  copyDir(path.join(SRC, 'css'), path.join(DIST, 'css'));
  copyDir(path.join(SRC, 'js'), path.join(DIST, 'js'));
  copyDir(path.join(SRC, 'img'), path.join(DIST, 'img'));

  const partials = loadPartials();
  const articles = loadArticles();
  const latestNewsCards = articles.slice(0, 3).map(buildNewsCard).join('\n');

  const sitemapUrls = [];

  // 1. Build root pages
  const pagesDir = path.join(SRC, 'pages');
  const pageFiles = fs.readdirSync(pagesDir).filter((f) => f.endsWith('.html')).sort();

  for (const file of pageFiles) {
    const raw = read(path.join(pagesDir, file));
    const metaMatch = /^<!--\s*@page\s*([\s\S]*?)-->\r?\n?/.exec(raw);
    if (!metaMatch) {
      throw new Error(`Missing <!-- @page { ... } --> header in src/pages/${file}`);
    }
    const meta = JSON.parse(metaMatch[1].trim());
    let body = raw.slice(metaMatch[0].length);

    if (file === 'index.html') {
      body = body.replaceAll('{{latestNewsCards}}', latestNewsCards);
    }

    let extraJsonLd = '';
    if (meta.extraJsonLd) {
      extraJsonLd = `<script type="application/ld+json">\n${JSON.stringify(meta.extraJsonLd, null, 2)}\n</script>`;
    }

    const canonicalPath = meta.canonicalPath || (file === 'index.html' ? '/' : `/${file}`);
    const html = renderFullPage(
      partials,
      {
        pageTitle: meta.title,
        pageDescription: meta.description,
        canonicalPath,
        activeNav: meta.activeNav || '',
        ogImagePath: meta.ogImage || '/img/og/ktsa-og-default.jpg',
        extraJsonLd,
      },
      body
    );

    write(path.join(DIST, file), html);
    sitemapUrls.push({
      loc: `${config.prodUrl}${canonicalPath}`,
      priority: file === 'index.html' ? '1.0' : meta.priority || '0.8',
      changefreq: meta.changefreq || 'monthly',
    });
  }

  // 2. Build Berita & Hebahan index page
  const categories = ['Semua', ...new Set(articles.map((a) => a.category))];
  const filterButtons = categories
    .map(
      (cat, idx) =>
        `<button type="button" class="filter-pill${idx === 0 ? ' active' : ''}" data-filter-btn="${escapeHtml(cat)}">${escapeHtml(cat)}</button>`
    )
    .join('\n');

  const beritaIndexBody = `
<section class="page-hero">
  <div class="container">
    <span class="eyebrow">Terkini Dari KTSA</span>
    <h1>Berita &amp; Hebahan</h1>
    <p>Kisah kejayaan alumni, liputan aktiviti pelajar, program komuniti serta hebahan rasmi Kolej Teknikal Sri Ayu di Kampar, Perak.</p>
    <div class="breadcrumb"><a href="{{base}}/index.html">Utama</a> / Berita &amp; Hebahan</div>
  </div>
</section>

<section class="section">
  <div class="container">
    <div class="filter-toolbar" data-filter-group="news">
      <div class="filter-pills" role="group" aria-label="Tapis mengikut kategori berita">
        ${filterButtons}
      </div>
      <div class="filter-search">
        <label for="newsSearch" class="sr-only">Cari artikel</label>
        <input type="search" id="newsSearch" placeholder="Cari artikel atau alumni..." autocomplete="off">
      </div>
    </div>

    <div class="news-grid" id="newsList">
      ${articles.map(buildNewsCard).join('\n')}
    </div>
    <p class="empty-state" id="newsEmpty" hidden>Tiada artikel sepadan dengan carian atau kategori pilihan anda.</p>
  </div>
</section>

<section class="section section-alt">
  <div class="container">
    <div class="cta-band">
      <h2>Ada Kisah Alumni atau Hebahan Untuk Dikongsi?</h2>
      <p>Graduan dan rakan industri KTSA dialu-alukan berkongsi perkembangan kerjaya serta peluang kolaborasi bersama kami.</p>
      <div class="cta-actions">
        <a href="{{base}}/hubungi.html" class="btn btn-navy">Hubungi Unit Komunikasi</a>
        <a href="{{base}}/pencapaian.html" class="btn btn-outline-navy">Lihat Pencapaian &amp; Alumni</a>
      </div>
    </div>
  </div>
</section>
`;

  write(
    path.join(DIST, 'berita', 'index.html'),
    renderFullPage(
      partials,
      {
        pageTitle: 'Berita & Hebahan | Kolej Teknikal Sri Ayu (KTSA) Kampar',
        pageDescription: 'Berita terkini, kisah kejayaan alumni, aktiviti pelajar dan hebahan rasmi Kolej Teknikal Sri Ayu (KTSA), kolej TVET swasta di Kampar, Perak.',
        canonicalPath: '/berita/',
        activeNav: 'berita',
      },
      beritaIndexBody
    )
  );
  sitemapUrls.push({ loc: `${config.prodUrl}/berita/`, priority: '0.8', changefreq: 'weekly' });

  // 3. Build individual article pages
  for (const article of articles) {
    const related = articles.filter((a) => a.slug !== article.slug).slice(0, 2);
    const missingBox =
      IS_STAGING && article.missingInfo.length > 0
        ? `<aside class="staging-note-box" aria-label="Senarai info untuk dilengkapkan">
            <h3>Nota Semakan Staging — Maklumat &amp; Bahan Yang Perlu Dilengkapkan</h3>
            <p>Kotak ini <strong>hanya dipaparkan di persekitaran staging</strong> dan akan disembunyikan secara automatik pada laman produksi <code>ktsa.edu.my</code>.</p>
            <ul>${article.missingInfo.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}</ul>
          </aside>`
        : '';

    const galleryHtml =
      Array.isArray(article.gallery) && article.gallery.length > 0
        ? `<div class="article-gallery">
            ${article.gallery
              .map(
                (src) =>
                  `<figure class="article-gallery-item"><img src="${BASE_PATH}${escapeHtml(src)}" alt="Foto dokumentasi — ${escapeHtml(article.title)}" loading="lazy"></figure>`
              )
              .join('\n')}
          </div>`
        : '';

    const sourceNote = article.sourceUrl
      ? `<p class="article-source">Sumber asal: <a href="${escapeHtml(article.sourceUrl)}" target="_blank" rel="noopener">${escapeHtml(article.sourceLabel || 'Pautan rasmi')}</a></p>`
      : article.sourceLabel
        ? `<p class="article-source">Sumber rujukan: ${escapeHtml(article.sourceLabel)}</p>`
        : '';

    const articleSchema = {
      '@context': 'https://schema.org',
      '@type': 'Article',
      headline: article.title,
      description: article.excerpt,
      image: `${config.prodUrl}${article.cover}`,
      datePublished: article.date,
      dateModified: article.date,
      author: { '@type': 'Organization', name: article.author },
      publisher: {
        '@type': 'Organization',
        name: config.name,
        logo: { '@type': 'ImageObject', url: `${config.prodUrl}/img/logo/logo.png` },
      },
      mainEntityOfPage: `${config.prodUrl}/berita/${article.slug}.html`,
    };

    const articleBody = `
<section class="page-hero page-hero-compact">
  <div class="container">
    <div class="breadcrumb"><a href="{{base}}/index.html">Utama</a> / <a href="{{base}}/berita/index.html">Berita &amp; Hebahan</a> / ${escapeHtml(article.category)}</div>
    <div class="article-hero-meta">
      <span class="news-cat news-cat-gold">${escapeHtml(article.category)}</span>
      <time datetime="${escapeHtml(article.date)}">${escapeHtml(formatDateMs(article.date))}</time>
      <span>· ${article.readTime} min bacaan</span>
    </div>
    <h1 class="article-title">${escapeHtml(article.title)}</h1>
    <p class="article-lead">${escapeHtml(article.excerpt)}</p>
  </div>
</section>

<section class="section">
  <div class="container container-narrow">
    <figure class="article-cover">
      <img src="${BASE_PATH}${article.cover}" alt="${escapeHtml(article.coverAlt)}" width="1200" height="675">
    </figure>
    ${missingBox}
    <article class="prose">
      ${article.bodyHtml}
    </article>
    ${galleryHtml}
    ${sourceNote}
    <div class="article-back">
      <a href="{{base}}/berita/index.html" class="btn btn-outline-navy">← Kembali ke Semua Berita</a>
      <a href="{{base}}/daftar.html" class="btn btn-gold">Daftar Program SKM</a>
    </div>
  </div>
</section>

<section class="section section-alt">
  <div class="container">
    <span class="eyebrow">Baca Juga</span>
    <h2 class="section-title">Artikel Berkaitan</h2>
    <div class="news-grid news-grid-2">
      ${related.map(buildNewsCard).join('\n')}
    </div>
  </div>
</section>
`;

    write(
      path.join(DIST, 'berita', `${article.slug}.html`),
      renderFullPage(
        partials,
        {
          pageTitle: `${article.title} | KTSA Kampar`,
          pageDescription: article.excerpt,
          canonicalPath: `/berita/${article.slug}.html`,
          ogType: 'article',
          ogImagePath: article.cover,
          activeNav: 'berita',
          extraJsonLd: `<script type="application/ld+json">\n${JSON.stringify(articleSchema, null, 2)}\n</script>`,
        },
        articleBody
      )
    );
    sitemapUrls.push({
      loc: `${config.prodUrl}/berita/${article.slug}.html`,
      priority: '0.7',
      changefreq: 'yearly',
    });
  }

  // 4. Write robots.txt, sitemap.xml, .nojekyll, and conditional CNAME
  write(path.join(DIST, '.nojekyll'), '');

  if (IS_STAGING) {
    write(path.join(DIST, 'robots.txt'), 'User-agent: *\nDisallow: /\n');
  } else {
    write(
      path.join(DIST, 'robots.txt'),
      `User-agent: *\nAllow: /\n\nSitemap: ${config.prodUrl}/sitemap.xml\n`
    );
    write(path.join(DIST, 'CNAME'), 'ktsa.edu.my\n');
  }

  const sitemapXml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${sitemapUrls
  .map(
    (u) => `  <url>
    <loc>${u.loc}</loc>
    <changefreq>${u.changefreq}</changefreq>
    <priority>${u.priority}</priority>
  </url>`
  )
  .join('\n')}
</urlset>
`;
  write(path.join(DIST, 'sitemap.xml'), sitemapXml);

  console.log(`Built KTSA website [${ENV}] (BASE_PATH="${BASE_PATH}") → ${pageFiles.length} root pages, ${articles.length} articles.`);
}

build();
