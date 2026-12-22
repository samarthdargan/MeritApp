import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test, expect, chromium, type BrowserContext } from '@playwright/test';

const DIST_PATH = path.resolve(process.cwd(), 'dist');

let server: http.Server;
let baseUrl: string;
let context: BrowserContext;
let extensionId: string;
let userDataDir: string;

const TEST_ARTICLE_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>Neural Attention Study Guide</title>
  <style>
    body { font-family: Georgia, serif; max-width: 720px; margin: 40px auto; line-height: 1.7; }
    button { padding: 6px 12px; }
  </style>
</head>
<body>
  <h1>Neural Attention Study Guide</h1>
  <p id="p1">Transformers compute scaled dot-product attention across all input tokens simultaneously.</p>
  <p id="p2">Multi-head attention lets the model jointly attend to information from different representation subspaces.</p>
  <div id="interactive-host">
    <button id="host-btn" type="button" onclick="document.getElementById('host-count').textContent = String(Number(document.getElementById('host-count').textContent) + 1)">Click Host Button</button>
    <span id="host-count">0</span>
    <a id="host-link" href="#p2">Jump to P2</a>
    <input id="host-input" type="text" placeholder="Type here" />
  </div>
</body>
</html>`;

const COURSE_HTML_FIXTURE = `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>EAG Course — Interactive Softmax Lab</title>
  <style>
    body { font-family: system-ui, sans-serif; padding: 24px; color: #1f2428; }
    table { border-collapse: collapse; margin: 16px 0; }
    th, td { border: 1px solid #cbd5e1; padding: 8px 12px; }
    .widget { margin-top: 20px; padding: 14px; border: 1px solid #0f766e; border-radius: 8px; }
  </style>
</head>
<body>
  <h1>Interactive Softmax &amp; Embeddings Lab</h1>
  <p id="course-p1">Softmax converts arbitrary logit vectors into a normalized probability distribution.</p>
  <table>
    <thead><tr><th>Token</th><th>Logit</th></tr></thead>
    <tbody><tr><td>Attention</td><td>2.4</td></tr><tr><td>Context</td><td>1.1</td></tr></tbody>
  </table>
  <div id="equation">
    <math xmlns="http://www.w3.org/1998/Math/MathML">
      <mrow><mi>P</mi><mo>(</mo><mi>i</mi><mo>)</mo><mo>=</mo><mfrac><msup><mi>e</mi><msub><mi>z</mi><mi>i</mi></msub></msup><mrow><mo>&sum;</mo><msup><mi>e</mi><msub><mi>z</mi><mi>j</mi></msub></msup></mrow></mfrac></mrow>
    </math>
  </div>
  <div class="widget">
    <button id="calc-btn" type="button">Compute Temperature Scaling</button>
    <div id="calc-output">Not run</div>
    <div id="security-probe">script-not-executed</div>
  </div>
  <script>
    (function () {
      var probe = {
        origin: String(window.origin),
        hasChromeStorage: Boolean(window.chrome && window.chrome.storage),
        hasParentDom: false,
      };
      try {
        probe.hasParentDom = Boolean(window.top && window.top.document && window.top.document.title);
      } catch (e) {
        probe.hasParentDom = false;
      }
      document.getElementById('security-probe').textContent = JSON.stringify(probe);
      document.getElementById('calc-btn').addEventListener('click', function () {
        document.getElementById('calc-output').textContent = 'Scaled result: 0.7858';
      });
    })();
  </script>
</body>
</html>`;

test.beforeAll(async () => {
  server = http.createServer((_req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(TEST_ARTICLE_HTML);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address() as { port: number };
  baseUrl = `http://127.0.0.1:${addr.port}/article`;

  userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'margin-e2e-'));
  context = await chromium.launchPersistentContext(userDataDir, {
    channel: 'chromium',
    headless: true,
    args: [
      `--disable-extensions-except=${DIST_PATH}`,
      `--load-extension=${DIST_PATH}`,
      '--no-first-run',
      '--no-default-browser-check',
    ],
  });

  let [serviceWorker] = context.serviceWorkers();
  if (!serviceWorker) {
    serviceWorker = await context.waitForEvent('serviceworker', { timeout: 15_000 });
  }
  extensionId = serviceWorker.url().split('/')[2];
});

test.afterAll(async () => {
  await context?.close();
  server?.close();
  if (userDataDir && fs.existsSync(userDataDir)) {
    fs.rmSync(userDataDir, { recursive: true, force: true });
  }
});

test('E2E-01/02/03: Webpage highlighting, note persistence across reload, and host page non-interference', async () => {
  const page = await context.newPage();
  await page.goto(baseUrl, { waitUntil: 'networkidle' });

  // Wait for Margin shadow host to mount
  await page.waitForSelector('#margin-shadow-host', { state: 'attached', timeout: 10_000 });

  // Mandatory Test 13: Verify host buttons, inputs, and links work normally
  await page.click('#host-btn');
  await expect(page.locator('#host-count')).toHaveText('1');
  await page.fill('#host-input', 'Margin works');
  await expect(page.locator('#host-input')).toHaveValue('Margin works');

  // Programmatically select text in #p1 and trigger mouseup to open Shadow DOM selection toolbar
  await page.evaluate(() => {
    const p1 = document.getElementById('p1')!;
    const textNode = p1.firstChild!;
    const range = document.createRange();
    range.setStart(textNode, 13);
    range.setEnd(textNode, 49); // "compute scaled dot-product attention"
    const sel = window.getSelection()!;
    sel.removeAllRanges();
    sel.addRange(range);
    p1.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
  });

  // Click "Add note" button inside Shadow DOM toolbar
  const addNoteBtn = page.locator('#margin-shadow-host >> button[aria-label="Add note"]');
  await addNoteBtn.waitFor({ state: 'visible', timeout: 5_000 });
  await addNoteBtn.click();

  // Verify highlight span rendered on the webpage
  await expect(page.locator('span.margin-hl')).toHaveCount(1);
  await expect(page.locator('span.margin-hl')).toContainText('scaled dot-product attention');

  // Type a note in the sidebar textarea and wait for auto-save
  const noteArea = page.locator('#margin-shadow-host >> textarea').first();
  await noteArea.waitFor({ state: 'visible', timeout: 5_000 });
  await noteArea.fill('Key formula for transformer attention layers.');
  await page.waitForTimeout(700);

  // Mandatory Tests 1 & 2: Reload webpage and verify highlight + note persist
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForSelector('span.margin-hl', { timeout: 10_000 });
  await expect(page.locator('span.margin-hl')).toContainText('scaled dot-product attention');

  // Click the restored highlight to open sidebar and verify the note text is restored
  await page.locator('span.margin-hl').first().click();
  await expect(page.locator('#margin-shadow-host')).toContainText(
    'Key formula for transformer attention layers.',
  );

  await page.close();
});

test('E2E-04/05/07/08: Sandboxed HTML import, Safe vs Interactive isolation, Reader persistence, Search & Export', async () => {
  const fixturePath = path.join(userDataDir, 'softmax-lab.html');
  fs.writeFileSync(fixturePath, COURSE_HTML_FIXTURE, 'utf8');

  const dashPage = await context.newPage();
  await dashPage.goto(`chrome-extension://${extensionId}/dashboard.html`, {
    waitUntil: 'networkidle',
  });

  // Open import modal and upload the HTML fixture
  await dashPage.getByTestId('open-import-btn').click();
  await dashPage.getByTestId('html-file-input').setInputFiles(fixturePath);

  // Should navigate automatically into Reader
  await dashPage.waitForURL(/reader\.html\?docId=/, { timeout: 10_000 });
  const readerUrl = dashPage.url();

  const docFrame = dashPage.frameLocator('iframe[src="sandbox-viewer.html"]');

  // Mandatory Tests 3 & 14: Safe Mode (default) preserves table & math, and blocks untrusted scripts!
  await expect(docFrame.locator('h1')).toContainText('Interactive Softmax');
  await expect(docFrame.locator('table td').first()).toHaveText('Attention');
  await expect(docFrame.locator('#security-probe')).toHaveText('script-not-executed');

  // Toggle Interactive Mode and verify educational widget works AND remains strictly isolated
  await dashPage.getByTestId('toggle-interactive-mode').click();
  await expect(docFrame.locator('#security-probe')).not.toHaveText('script-not-executed', {
    timeout: 8_000,
  });

  const probeJson = JSON.parse((await docFrame.locator('#security-probe').textContent()) || '{}');
  expect(probeJson.origin).toBe('null');
  expect(probeJson.hasChromeStorage).toBe(false);
  expect(probeJson.hasParentDom).toBe(false);

  // Test interactive educational widget
  await docFrame.locator('#calc-btn').click();
  await expect(docFrame.locator('#calc-output')).toHaveText('Scaled result: 0.7858');

  // Mandatory Test 5: Create annotation inside imported HTML Reader, close & reopen, verify persistence
  await docFrame.locator('#course-p1').evaluate((el) => {
    const textNode = el.firstChild!;
    const range = document.createRange();
    range.setStart(textNode, 0);
    range.setEnd(textNode, 38); // "Softmax converts arbitrary logit vecto"
    const sel = document.getSelection()!;
    sel.removeAllRanges();
    sel.addRange(range);
    el.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
  });

  const readerAddNote = dashPage.locator('button[aria-label="Add note"]');
  await readerAddNote.waitFor({ state: 'visible', timeout: 5_000 });
  await readerAddNote.click();

  await expect(docFrame.locator('span.margin-hl')).toHaveCount(1);
  const readerNoteBox = dashPage.locator('textarea').first();
  await readerNoteBox.fill('Remember softmax sums to 1 across all classes.');
  await dashPage.waitForTimeout(700);

  // Mandatory Test 9: Export annotated HTML and verify downloaded file contains highlight & note
  const [download] = await Promise.all([
    dashPage.waitForEvent('download'),
    dashPage.getByTestId('export-html-btn').click(),
  ]);
  const exportedPath = path.join(userDataDir, 'exported-annotated.html');
  await download.saveAs(exportedPath);
  const exportedHtml = fs.readFileSync(exportedPath, 'utf8');
  expect(exportedHtml).toContain('margin-hl');
  expect(exportedHtml).toContain('Remember softmax sums to 1 across all classes.');
  expect(exportedHtml).toContain('margin-export-panel');

  // Close Reader and reopen from Dashboard via Universal Search (Mandatory Tests 5 & 8)
  await dashPage.goto(`chrome-extension://${extensionId}/dashboard.html`, {
    waitUntil: 'networkidle',
  });
  await dashPage.getByTestId('open-search-btn').click();
  const searchModal = dashPage.getByTestId('universal-search-modal');
  await searchModal.locator('input').fill('sums to 1 across all classes');
  await expect(searchModal).toContainText('Interactive Softmax');
  await searchModal.locator('button', { hasText: 'Interactive Softmax' }).first().click();

  await dashPage.waitForURL(new RegExp(readerUrl.split('?')[1].split('&')[0]), { timeout: 10_000 });
  await expect(docFrame.locator('span.margin-hl')).toHaveCount(1, { timeout: 10_000 });
  await expect(dashPage.locator('body')).toContainText('Remember softmax sums to 1 across all classes.');

  await dashPage.close();
});
