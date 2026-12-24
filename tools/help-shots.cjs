// Makes the pictures of the "วิธีใช้" window from demo data (no real jobs or names).
// Run again when buttons or labels change:  python3 -m http.server 8198 -d site   then   node tools/help-shots.cjs site/help
const { chromium } = require('playwright');
const out = process.argv[2];
(async () => {
  const b = await chromium.launch();
  const page = async () => {
    const p = await b.newPage({ viewport: { width: 390, height: 900 }, deviceScaleFactor: 2 });
    await p.goto('http://127.0.0.1:8198/?demo'); await p.waitForSelector('.truck');
    await p.addStyleTag({ content: '*,::before{transition:none!important;animation:none!important} .tools{position:static!important} .made-by,.toast,.stamp{display:none!important} .ring{outline:4px solid #DC2626!important;outline-offset:3px}' });
    await p.evaluate(() => document.fonts.ready);
    return p;
  };
  const truck = p => p.locator('.truck', { hasText: '15:00' });
  const ring = async l => l.evaluate(e => { document.activeElement?.blur(); e.classList.add('ring'); });
  const shot = async (p, name, from, to, pad = 10) => {
    const [a, z] = [await from.boundingBox(), await to.boundingBox()];
    await p.screenshot({ path: `${out}/${name}.png`, fullPage: true, clip: { x: 0, y: a.y - pad, width: 390, height: z.y + z.height - a.y + pad * 2 } });
  };
  await Promise.all([
    (async () => { const p = await page(); await ring(p.locator('#q')); await ring(p.locator('.truck').first().locator('summary')); await shot(p, 'find', p.locator('#q'), p.locator('.truck').first()); })(),
    (async () => { const p = await page(); await ring(p.locator('.pick').first()); await p.locator('.pick').first().click(); await ring(p.locator('.pick').first()); await ring(p.locator('#xls')); await shot(p, 'excel', p.locator('#xls'), p.locator('.truck').first()); })(),
    (async () => {
      const p = await page(); await truck(p).locator('summary').click(); await ring(truck(p).locator('.recv'));
      await shot(p, 'receive', truck(p).locator('summary'), truck(p).locator('.recv'), 14);
      await truck(p).locator('.recv').click(); await p.fill('#emp', 'L123456'); await p.fill('#empName', 'สมชาย ใจดี'); await ring(p.locator('#dlgOk'));
      await p.locator('#dlg').screenshot({ path: `${out}/name.png` });
      await p.click('#dlgOk'); await p.click('#tabs button[data-v="1"]'); await ring(p.locator('#tabs button[data-v="1"]'));
      if (!await truck(p).evaluate(e => e.open)) await truck(p).locator('summary').click();
      await ring(truck(p).locator('.undo')); await shot(p, 'undo', p.locator('#tabs'), truck(p).locator('.undo'), 14);
    })(),
  ]);
  await b.close();
})().catch(e => { console.error(e.message); process.exit(1); });
