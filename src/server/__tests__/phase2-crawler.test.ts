import assert from "node:assert/strict";
import test from "node:test";

test("Phase 2: SSRF guard blocks private, loopback, and local URLs", async () => {
  const { validatePublicUrl, isPrivateIp } = await import("../crawler/url-utils");
  assert.equal(isPrivateIp("127.0.0.1"), true);
  assert.equal(isPrivateIp("10.0.0.5"), true);
  assert.equal(isPrivateIp("169.254.169.254"), true);
  assert.equal(isPrivateIp("192.168.1.1"), true);
  assert.equal(isPrivateIp("::1"), true);
  assert.equal(isPrivateIp("8.8.8.8"), false);

  assert.equal(await validatePublicUrl("http://127.0.0.1:8080/admin"), null);
  assert.equal(await validatePublicUrl("http://localhost:3000"), null);
  assert.equal(await validatePublicUrl("http://169.254.169.254/latest/meta-data/"), null);
  assert.equal(await validatePublicUrl("file:///etc/passwd"), null);
  assert.equal(await validatePublicUrl("https://user:pass@example.com"), null);
});

test("Phase 2: full-content HTML extraction captures text, markdown, sections, FAQs, tables, and pagination", async () => {
  const { extractPageContent, extractLinksFromHtml } = await import("../crawler/extractor");

  const html = `
    <html lang="en">
      <head>
        <title>Best Running Shoes Guide</title>
        <meta name="description" content="Complete guide to running shoes." />
        <link rel="next" href="/guide?page=2" />
        <script type="application/ld+json">
          {"@type":"FAQPage","mainEntity":[{"@type":"Question","name":"How often should I replace running shoes?","acceptedAnswer":{"@type":"Answer","text":"Every 300 to 500 miles depending on cushioning."}}]}
        </script>
      </head>
      <body>
        <main>
          <h1>Best Running Shoes Guide</h1>
          <p>Choosing the right running shoe improves comfort, reduces injury risk, and supports long-distance training across road and trail surfaces.</p>
          <h2>Top Models Compared</h2>
          <p>Below is a comparison of leading models from Brooks, Asics, and Hoka based on weight and cushioning.</p>
          <table>
            <thead><tr><th>Model</th><th>Weight</th><th>Drop</th></tr></thead>
            <tbody>
              <tr><td>Brooks Ghost 16</td><td>270g</td><td>12mm</td></tr>
              <tr><td>Hoka Clifton 9</td><td>248g</td><td>5mm</td></tr>
            </tbody>
          </table>
          <ul>
            <li>Check arch support</li>
            <li>Verify heel-to-toe drop</li>
          </ul>
          <h3>What is heel-to-toe drop?</h3>
          <p>It is the height difference between the heel and forefoot of a shoe.</p>
          <a href="/shoes/trail">Trail Shoes</a>
        </main>
      </body>
    </html>
  `;

  const page = extractPageContent({
    html,
    url: "https://example.com/guide",
    scopeKey: "test-proj",
    isPublicCitation: false,
    extractor: "node",
  });

  assert.equal(page.title, "Best Running Shoes Guide");
  assert.ok(page.fullText.includes("Brooks Ghost 16"));
  assert.ok(page.markdown.length > 50);
  assert.ok(page.sections.length >= 2);
  assert.equal(page.faqs.length, 2);
  assert.equal(page.tables.length, 1);
  assert.deepEqual(page.tables[0].headers, ["Model", "Weight", "Drop"]);
  assert.equal(page.lists.length, 1);
  assert.equal(page.needsJs, false);

  const links = extractLinksFromHtml(html, "https://example.com/guide");
  assert.ok(links.paginationLinks.includes("https://example.com/guide?page=2"));
  assert.ok(links.internalLinks.includes("https://example.com/shoes/trail"));
});

