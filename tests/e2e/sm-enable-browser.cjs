const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({ headless: false });
  const context = await browser.newContext({ locale: 'zh-CN', viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();

  console.log('1. 登录...');
  await page.goto('http://127.0.0.1:3000/', { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.locator('input[type="text"], input[name="username"]').first().fill('admin');
  await page.locator('input[type="password"]').first().fill('G}>~GxRy+*:\\F,UQ');
  await page.locator('button[type="submit"]').first().click();
  await page.waitForTimeout(5000);

  console.log('2. 进入插件管理页面...');
  await page.goto('http://127.0.0.1:3000/plugins', { waitUntil: 'domcontentloaded', timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(3000);

  console.log('3. 找到 training-core 并启用...');
  // 查找所有包含 training-core 的行
  const trainingCoreRow = page.locator('tr:has-text("training-core"), .v-list-item:has-text("training-core"), [role="button"]:has-text("training-core")').first();
  if (await trainingCoreRow.isVisible().catch(() => false)) {
    await trainingCoreRow.scrollIntoViewIfNeeded().catch(() => {});
    await page.screenshot({ path: '/tmp/sm-en-01-training-core.png', fullPage: true });
    // 点击该行展开
    await trainingCoreRow.click().catch(() => {});
    await page.waitForTimeout(2000);
    // 找启用按钮
    const enableBtn = page.locator('button:has-text("启用"), button:has-text("Enable"), .v-btn:has-text("启用")').first();
    if (await enableBtn.isVisible().catch(() => false)) {
      console.log('   点击启用 training-core...');
      await enableBtn.click().catch(() => {});
      await page.waitForTimeout(5000);
      await page.screenshot({ path: '/tmp/sm-en-02-training-core-enabled.png', fullPage: true });
    }
  } else {
    console.log('   未找到 training-core 行');
  }

  console.log('4. 找到 training-workspace 并启用...');
  await page.goto('http://127.0.0.1:3000/plugins', { waitUntil: 'domcontentloaded', timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(3000);
  const trainingWsRow = page.locator('tr:has-text("training-workspace"), .v-list-item:has-text("training-workspace")').first();
  if (await trainingWsRow.isVisible().catch(() => false)) {
    await trainingWsRow.scrollIntoViewIfNeeded().catch(() => {});
    await trainingWsRow.click().catch(() => {});
    await page.waitForTimeout(2000);
    await page.screenshot({ path: '/tmp/sm-en-03-training-ws.png', fullPage: true });
    const enableBtn2 = page.locator('button:has-text("启用")').first();
    if (await enableBtn2.isVisible().catch(() => false)) {
      console.log('   点击启用 training-workspace...');
      await enableBtn2.click().catch(() => {});
      await page.waitForTimeout(8000);
      await page.screenshot({ path: '/tmp/sm-en-04-training-ws-enabled.png', fullPage: true });
      console.log('   URL:', page.url());
    }
  } else {
    console.log('   未找到 training-workspace 行');
  }

  console.log('5. 找到 scm-gitea 并启用...');
  await page.goto('http://127.0.0.1:3000/plugins', { waitUntil: 'domcontentloaded', timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(3000);
  const scmRow = page.locator('tr:has-text("scm-gitea"), .v-list-item:has-text("scm-gitea")').first();
  if (await scmRow.isVisible().catch(() => false)) {
    await scmRow.scrollIntoViewIfNeeded().catch(() => {});
    await scmRow.click().catch(() => {});
    await page.waitForTimeout(2000);
    const enableBtn3 = page.locator('button:has-text("启用")').first();
    if (await enableBtn3.isVisible().catch(() => false)) {
      console.log('   点击启用 scm-gitea...');
      await enableBtn3.click().catch(() => {});
      await page.waitForTimeout(5000);
      await page.screenshot({ path: '/tmp/sm-en-05-scm-enabled.png', fullPage: true });
    }
  }

  console.log('\n浏览器保持打开 15 秒...');
  await page.waitForTimeout(15000);
  await browser.close();
  console.log('测试完成。');
})();
