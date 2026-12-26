import fs from "node:fs";
import path from "node:path";

const ROOT_DIR = process.cwd();
const DIST_DIR = path.join(ROOT_DIR, "dist");
const CMS_PATH = path.join(ROOT_DIR, "src", "data", "cms-data.json");
const CLINICS_SEO_PATH = path.join(ROOT_DIR, "src", "data", "islamabad-clinics-seo.json");
const BASE_URL = "https://farhanbadshah.com";

function escapeHtml(str = "") {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function escapeAttr(str = "") {
  return escapeHtml(str).replace(/\r?\n/g, " ").trim();
}

function resolveUrl(url = "") {
  if (!url) return `${BASE_URL}/doc-farhan.png`;
  if (url.startsWith("http://") || url.startsWith("https://")) return url;
  return `${BASE_URL}${url.startsWith("/") ? "" : "/"}${url}`;
}

function inlineMarkdownToHtml(raw = "") {
  let s = escapeHtml(raw);
  s = s.replace(/\*\*([^*]+?)\*\*/g, "<strong>$1</strong>");
  s = s.replace(/\*([^*]+?)\*/g, "<em>$1</em>");
  return s;
}

function markdownToSemanticHtml(content = "") {
  const lines = String(content).split(/\r?\n/);
  const out = [];
  let inList = false;

  const closeList = () => {
    if (inList) {
      out.push("</ul>");
      inList = false;
    }
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      closeList();
      continue;
    }

    if (/^####\s+/.test(line)) {
      closeList();
      out.push(`<h4>${inlineMarkdownToHtml(line.replace(/^####\s+/, ""))}</h4>`);
    } else if (/^###\s+/.test(line)) {
      closeList();
      out.push(`<h3>${inlineMarkdownToHtml(line.replace(/^###\s+/, ""))}</h3>`);
    } else if (/^##\s+/.test(line)) {
      closeList();
      out.push(`<h2>${inlineMarkdownToHtml(line.replace(/^##\s+/, ""))}</h2>`);
    } else if (/^#\s+/.test(line)) {
      closeList();
      out.push(`<h2>${inlineMarkdownToHtml(line.replace(/^#\s+/, ""))}</h2>`);
    } else if (/^>\s+/.test(line)) {
      closeList();
      out.push(
        `<blockquote>${inlineMarkdownToHtml(line.replace(/^>\s+/, ""))}</blockquote>`,
      );
    } else if (/^([•\-*])\s+/.test(line)) {
      if (!inList) {
        out.push("<ul>");
        inList = true;
      }
      out.push(
        `<li>${inlineMarkdownToHtml(line.replace(/^([•\-*])\s+/, ""))}</li>`,
      );
    } else if (/^\d+\.\s+/.test(line)) {
      closeList();
      out.push(`<p>${inlineMarkdownToHtml(line)}</p>`);
    } else {
      closeList();
      out.push(`<p>${inlineMarkdownToHtml(line)}</p>`);
    }
  }
  closeList();
  return out.join("\n");
}

function buildHomeStaticBody(cms) {
  const {
    hero = {},
    bio = [],
    services = [],
    clinics = [],
    qualifications = [],
    licenses = [],
    testimonials = [],
    faqs = [],
    articles = [],
    contact = {},
  } = cms;

  return `
<div id="seo-prerender" style="max-width:960px;margin:0 auto;padding:24px;font-family:system-ui,sans-serif;color:#0f172a">
  <header>
    <h1>${escapeHtml(hero.name || "Dr. Farhan Badshah")} — ${escapeHtml(hero.title || "Consultant Physiotherapist in Islamabad")}</h1>
    <p>${escapeHtml(hero.subtitle || "")}</p>
    <p>Phone / WhatsApp: <a href="${escapeAttr(contact.phoneHref || "tel:+923329579368")}">${escapeHtml(contact.phone || "+92 332 9579368")}</a> | Email: ${escapeHtml(contact.email || "farhanbadshah30@gmail.com")}</p>
  </header>
  <section id="about">
    <h2>About Dr. Farhan Badshah</h2>
    ${bio.map((p) => `<p>${escapeHtml(p)}</p>`).join("\n    ")}
    <h3>Qualifications &amp; International Licenses</h3>
    <ul>
      ${qualifications.map((q) => `<li>${escapeHtml(q.title)} (${escapeHtml(q.institution)})</li>`).join("\n      ")}
      ${licenses.map((l) => `<li>${escapeHtml(l.code)} (${escapeHtml(l.region)}) — ${escapeHtml(l.fullName)}</li>`).join("\n      ")}
    </ul>
  </section>
  <section id="services">
    <h2>Physiotherapy &amp; Rehabilitation Services in Islamabad</h2>
    <ul>
      ${services.map((s) => `<li><strong>${escapeHtml(s.title)}</strong>: ${escapeHtml(s.description)}</li>`).join("\n      ")}
    </ul>
  </section>
  <section id="locations">
    <h2>Islamabad Clinic Locations &amp; Timings</h2>
    <ul>
      ${clinics.map((c) => `<li><strong>${escapeHtml(c.name)}</strong> — ${escapeHtml(c.address)} (${escapeHtml(c.timing)}, ${escapeHtml(c.days)})</li>`).join("\n      ")}
    </ul>
  </section>
  <section id="articles">
    <h2>Clinical Articles &amp; Patient Guides</h2>
    <ul>
      ${articles.map((a) => `<li><a href="/articles/${escapeAttr(a.slug || a.id)}">${escapeHtml(a.title)}</a> — ${escapeHtml(a.description)}</li>`).join("\n      ")}
    </ul>
  </section>
  <section id="reviews">
    <h2>Patient Reviews</h2>
    <ul>
      ${testimonials.map((t) => `<li><strong>${escapeHtml(t.name)}</strong> (${escapeHtml(String(t.rating))}/5): "${escapeHtml(t.quote)}"</li>`).join("\n      ")}
    </ul>
  </section>
  <section id="faq">
    <h2>Frequently Asked Questions</h2>
    ${faqs.map((f) => `<div><h3>${escapeHtml(f.question)}</h3><p>${escapeHtml(f.answer)}</p></div>`).join("\n    ")}
  </section>
</div>`;
}

function replaceMetaTag(html, attr, key, value) {
  const re = new RegExp(
    `<meta\\s+${attr}=["']${key}["']\\s+content=["'][^"']*["']\\s*\\/?>`,
    "i",
  );
  const tag = `<meta ${attr}="${key}" content="${escapeAttr(value)}" />`;
  if (re.test(html)) {
    return html.replace(re, tag);
  }
  return html.replace("</head>", `    ${tag}\n  </head>`);
}

function replaceArticlePageHtml(templateHtml, article, cms) {
  const slug = article.slug || article.id;
  const canonical = `${BASE_URL}/articles/${slug}`;
  const pageTitle = `${article.title} | Dr. Farhan Badshah Physiotherapist Islamabad`;
  const description = article.description || "";
  const keywords = `${article.title}, ${article.category || "Physiotherapy"}, physiotherapist Islamabad, Dr Farhan Badshah, rehabilitation Islamabad`;
  const image = resolveUrl(article.imageUrl);

  let html = templateHtml;
  html = html.replace(/<title>[\s\S]*?<\/title>/i, `<title>${escapeHtml(pageTitle)}</title>`);
  html = replaceMetaTag(html, "name", "title", pageTitle);
  html = replaceMetaTag(html, "name", "description", description);
  html = replaceMetaTag(html, "name", "keywords", keywords);
  html = html.replace(
    /<link\s+rel=["']canonical["']\s+href=["'][^"']*["']\s*\/?>/i,
    `<link rel="canonical" href="${escapeAttr(canonical)}" />`,
  );
  html = replaceMetaTag(html, "property", "og:type", "article");
  html = replaceMetaTag(html, "property", "og:title", article.title);
  html = replaceMetaTag(html, "property", "og:description", description);
  html = replaceMetaTag(html, "property", "og:url", canonical);
  html = replaceMetaTag(html, "property", "og:image", image);
  html = replaceMetaTag(html, "name", "twitter:title", article.title);
  html = replaceMetaTag(html, "name", "twitter:description", description);
  html = replaceMetaTag(html, "name", "twitter:image", image);

  const schema = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "MedicalWebPage",
        "@id": `${canonical}#webpage`,
        headline: article.title,
        name: article.title,
        description,
        image,
        url: canonical,
        inLanguage: "en-PK",
        mainEntityOfPage: canonical,
        speakable: {
          "@type": "SpeakableSpecification",
          cssSelector: ["h1", "article p:first-of-type", "article h2"],
        },
        author: {
          "@type": "Physician",
          name: cms.hero?.name || "Dr. Farhan Badshah",
          url: `${BASE_URL}/`,
          medicalSpecialty: "Physiotherapy & Sports Rehabilitation",
        },
        reviewedBy: {
          "@type": "Physician",
          name: cms.hero?.name || "Dr. Farhan Badshah",
          url: `${BASE_URL}/`,
        },
        publisher: {
          "@type": "MedicalBusiness",
          name: "Dr. Farhan Badshah Physiotherapy Clinic Islamabad",
          url: `${BASE_URL}/`,
        },
        datePublished: article.date || "2026-12-06",
        dateModified: article.date || "2026-12-06",
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Home", item: `${BASE_URL}/` },
          {
            "@type": "ListItem",
            position: 2,
            name: "Clinical Guides",
            item: `${BASE_URL}/#articles`,
          },
          {
            "@type": "ListItem",
            position: 3,
            name: article.title,
            item: canonical,
          },
        ],
      },
    ],
  };

  html = html.replace(
    /<script\s+type=["']application\/ld\+json["']>[\s\S]*?<\/script>/i,
    `<script type="application/ld+json">\n${JSON.stringify(schema, null, 2)}\n    </script>`,
  );

  const articleBody = `
<div id="seo-prerender" style="max-width:860px;margin:0 auto;padding:24px;font-family:system-ui,sans-serif;color:#0f172a">
  <nav aria-label="Breadcrumb"><a href="/">Home</a> / <a href="/#articles">Clinical Guides</a> / <span>${escapeHtml(article.title)}</span></nav>
  <article>
    <p><strong>${escapeHtml(article.category || "Physiotherapy")}</strong> • ${escapeHtml(article.readTime || "5 min read")} • ${escapeHtml(article.date || "")}</p>
    <h1>${escapeHtml(article.title)}</h1>
    <p>${escapeHtml(description)}</p>
    <p><em>Medically reviewed by ${escapeHtml(cms.hero?.name || "Dr. Farhan Badshah")} (DPT, MS Sports Physiotherapy — CORU Ireland, SCFHS KSA, AHPC Pakistan)</em></p>
    ${markdownToSemanticHtml(article.content)}
  </article>
  <footer>
    <p>Book a physiotherapy consultation in Islamabad: <a href="${escapeAttr(cms.contact?.phoneHref || "tel:+923329579368")}">${escapeHtml(cms.contact?.phone || "+92 332 9579368")}</a></p>
  </footer>
</div>`;

  html = html.replace(
    '<div id="root"></div>',
    `<div id="root">${articleBody}</div>`,
  );

  return html;
}

function replaceClinicPageHtml(templateHtml, profile, cms) {
  const canonical = `${BASE_URL}/islamabad/${profile.slug}`;
  const keywords = `physiotherapist in ${profile.sector}, best physiotherapist in Islamabad, ${profile.clinicName} physiotherapist, Dr Farhan Badshah, ${profile.nearbySectors.join(", ")}`;
  const image = `${BASE_URL}/doc-farhan.png`;

  let html = templateHtml;
  html = html.replace(/<title>[\s\S]*?<\/title>/i, `<title>${escapeHtml(profile.pageTitle)}</title>`);
  html = replaceMetaTag(html, "name", "title", profile.pageTitle);
  html = replaceMetaTag(html, "name", "description", profile.metaDescription);
  html = replaceMetaTag(html, "name", "keywords", keywords);
  html = html.replace(
    /<link\s+rel=["']canonical["']\s+href=["'][^"']*["']\s*\/?>/i,
    `<link rel="canonical" href="${escapeAttr(canonical)}" />`,
  );
  html = replaceMetaTag(html, "property", "og:type", "website");
  html = replaceMetaTag(html, "property", "og:title", profile.pageTitle);
  html = replaceMetaTag(html, "property", "og:description", profile.metaDescription);
  html = replaceMetaTag(html, "property", "og:url", canonical);
  html = replaceMetaTag(html, "property", "og:image", image);
  html = replaceMetaTag(html, "name", "twitter:title", profile.pageTitle);
  html = replaceMetaTag(html, "name", "twitter:description", profile.metaDescription);
  html = replaceMetaTag(html, "name", "twitter:image", image);

  const schema = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "MedicalClinic",
        "@id": `${canonical}#clinic`,
        name: `${cms.hero?.name || "Dr. Farhan Badshah"} @ ${profile.clinicName} (${profile.sector})`,
        description: profile.metaDescription,
        url: canonical,
        image,
        telephone: profile.phone,
        priceRange: "$$",
        medicalSpecialty: "Physiotherapy",
        address: {
          "@type": "PostalAddress",
          streetAddress: profile.address,
          addressLocality: "Islamabad",
          addressRegion: "Islamabad Capital Territory",
          postalCode: "44000",
          addressCountry: "PK",
        },
        geo: {
          "@type": "GeoCoordinates",
          latitude: profile.geo.latitude,
          longitude: profile.geo.longitude,
        },
        areaServed: profile.nearbySectors,
        openingHoursSpecification: [
          {
            "@type": "OpeningHoursSpecification",
            dayOfWeek: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
            opens: profile.opens,
            closes: profile.closes,
          },
        ],
        hasMap: profile.mapsUrl,
      },
      {
        "@type": "FAQPage",
        mainEntity: profile.faqs.map((f) => ({
          "@type": "Question",
          name: f.question,
          acceptedAnswer: { "@type": "Answer", text: f.answer },
        })),
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Home", item: `${BASE_URL}/` },
          { "@type": "ListItem", position: 2, name: "Islamabad Clinics", item: `${BASE_URL}/#locations` },
          { "@type": "ListItem", position: 3, name: profile.sector, item: canonical },
        ],
      },
    ],
  };

  html = html.replace(
    /<script\s+type=["']application\/ld\+json["']>[\s\S]*?<\/script>/i,
    `<script type="application/ld+json">\n${JSON.stringify(schema, null, 2)}\n    </script>`,
  );

  const clinicBody = `
<div id="seo-prerender" style="max-width:860px;margin:0 auto;padding:24px;font-family:system-ui,sans-serif;color:#0f172a">
  <nav aria-label="Breadcrumb"><a href="/">Home</a> / <a href="/#locations">Islamabad Clinics</a> / <span>${escapeHtml(profile.sector)}</span></nav>
  <main>
    <h1>${escapeHtml(profile.h1)}</h1>
    <p>${escapeHtml(profile.intro)}</p>
    <h2>Clinic Details &amp; Timings</h2>
    <p><strong>Address:</strong> ${escapeHtml(profile.address)}</p>
    <p><strong>Timings:</strong> ${escapeHtml(profile.timing)} (${escapeHtml(profile.days)})</p>
    <p><strong>Phone / WhatsApp:</strong> <a href="tel:${escapeAttr(profile.phone)}">${escapeHtml(profile.phone)}</a></p>
    <h2>Highlights</h2>
    <ul>${profile.highlights.map((h) => `<li>${escapeHtml(h)}</li>`).join("\n      ")}</ul>
    <h2>Areas Served</h2>
    <p>${profile.nearbySectors.map((s) => escapeHtml(s)).join(", ")}</p>
    <h2>Frequently Asked Questions</h2>
    ${profile.faqs.map((f) => `<div><h3>${escapeHtml(f.question)}</h3><p>${escapeHtml(f.answer)}</p></div>`).join("\n    ")}
  </main>
</div>`;

  return html.replace('<div id="root"></div>', `<div id="root">${clinicBody}</div>`);
}

function buildSitemapXml(articles = [], clinics = []) {
  const today = new Date().toISOString().slice(0, 10);
  const articleUrls = articles
    .map(
      (a) => `  <url>
    <loc>${BASE_URL}/articles/${escapeHtml(a.slug || a.id)}</loc>
    <lastmod>${today}</lastmod>
    <changefreq>weekly</changefreq>
    <priority>0.9</priority>
  </url>`,
    )
    .join("\n");

  const clinicUrls = clinics
    .map(
      (c) => `  <url>
    <loc>${BASE_URL}/islamabad/${escapeHtml(c.slug)}</loc>
    <lastmod>${today}</lastmod>
    <changefreq>weekly</changefreq>
    <priority>0.95</priority>
  </url>`,
    )
    .join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
        xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
        xsi:schemaLocation="http://www.sitemaps.org/schemas/sitemap/0.9
        http://www.sitemaps.org/schemas/sitemap/0.9/sitemap.xsd">
  <url>
    <loc>${BASE_URL}/</loc>
    <lastmod>${today}</lastmod>
    <changefreq>daily</changefreq>
    <priority>1.0</priority>
  </url>
${clinicUrls}
${articleUrls}
</urlset>
`;
}

function main() {
  const distIndexPath = path.join(DIST_DIR, "index.html");
  if (!fs.existsSync(distIndexPath)) {
    throw new Error("dist/index.html not found. Run vite build first.");
  }

  const templateHtml = fs.readFileSync(distIndexPath, "utf8");
  const cms = JSON.parse(fs.readFileSync(CMS_PATH, "utf8"));

  // 1. Prerender Home Page into dist/index.html
  const homeHtml = templateHtml.replace(
    '<div id="root"></div>',
    `<div id="root">${buildHomeStaticBody(cms)}</div>`,
  );
  fs.writeFileSync(distIndexPath, homeHtml, "utf8");
  console.log("Prerendered static SEO/AEO snapshot for / -> dist/index.html");

  // 2. Prerender each article route -> dist/articles/<slug>/index.html
  const articles = cms.articles || [];
  for (const article of articles) {
    const slug = article.slug || article.id;
    const outDir = path.join(DIST_DIR, "articles", slug);
    fs.mkdirSync(outDir, { recursive: true });
    const outPath = path.join(outDir, "index.html");
    fs.writeFileSync(
      outPath,
      replaceArticlePageHtml(templateHtml, article, cms),
      "utf8",
    );
    console.log(`Prerendered /articles/${slug} -> ${path.relative(ROOT_DIR, outPath)}`);
  }

  // 3. Prerender each Islamabad sector clinic route -> dist/islamabad/<slug>/index.html
  const clinicProfiles = fs.existsSync(CLINICS_SEO_PATH)
    ? JSON.parse(fs.readFileSync(CLINICS_SEO_PATH, "utf8"))
    : [];
  for (const profile of clinicProfiles) {
    const outDir = path.join(DIST_DIR, "islamabad", profile.slug);
    fs.mkdirSync(outDir, { recursive: true });
    const outPath = path.join(outDir, "index.html");
    fs.writeFileSync(
      outPath,
      replaceClinicPageHtml(templateHtml, profile, cms),
      "utf8",
    );
    console.log(`Prerendered /islamabad/${profile.slug} -> ${path.relative(ROOT_DIR, outPath)}`);
  }

  // 3b. Emit clean SPA shell HTML for /admin (noindex) and /articles so Vercel cleanUrls serves HTTP 200.
  const adminOutDir = path.join(DIST_DIR, "admin");
  fs.mkdirSync(adminOutDir, { recursive: true });
  const adminHtml = templateHtml
    .replace(/<meta name="robots"[^>]*>/gi, '<meta name="robots" content="noindex, nofollow" />')
    .replace(/<title>[^<]*<\/title>/i, "<title>Admin Panel | Dr. Farhan Badshah</title>");
  fs.writeFileSync(path.join(adminOutDir, "index.html"), adminHtml, "utf8");
  console.log("Generated SPA shell /admin -> dist/admin/index.html (noindex)");

  const articlesIndexDir = path.join(DIST_DIR, "articles");
  fs.mkdirSync(articlesIndexDir, { recursive: true });
  fs.writeFileSync(path.join(articlesIndexDir, "index.html"), templateHtml, "utf8");
  console.log("Generated SPA shell /articles -> dist/articles/index.html");

  // 4. Update dist/sitemap.xml & public/sitemap.xml
  const sitemapXml = buildSitemapXml(articles, clinicProfiles);
  fs.writeFileSync(path.join(DIST_DIR, "sitemap.xml"), sitemapXml, "utf8");
  fs.writeFileSync(
    path.join(ROOT_DIR, "public", "sitemap.xml"),
    sitemapXml,
    "utf8",
  );
  console.log(`Generated sitemap.xml with ${articles.length + clinicProfiles.length + 1} URLs`);
}

main();
