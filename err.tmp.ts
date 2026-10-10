import { chromium } from 'playwright';
async function main() {
  const browser = await chromium.launch();
  const page = await (await browser.newContext()).newPage();
  page.on('pageerror', e => console.log('PAGE-ERR:\n' + ((e as any)?.stack || String(e)).split('\n').slice(0, 10).join('\n') + '\n---'));
  await page.goto('http://localhost:8098/2up0bnx2gj', { waitUntil: 'networkidle' });
  await page.waitForTimeout(4000);
  const input = page.locator('.url-field').first();
  await input.click();
  await input.fill('test query');
  await page.waitForTimeout(1800);
  await page.keyboard.press('ArrowDown');
  await page.waitForTimeout(300);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(5000);
  await browser.close();
}
main().catch(e => { console.error(e); process.exit(1); });
