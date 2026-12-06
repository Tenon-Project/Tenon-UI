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
  await page.screenshot({ path: '/tmp/sm-tr-01-plugins.png', fullPage: true });

  // 找所有可点击的行/卡片
  const rows = await page.locator('tr, .v-card, .v-list-item, [role="button"], .plugin-item').allTextContents();
  console.log('   插件列表项:', rows.slice(0, 30).map(r => r.trim().substring(0, 80)).join(' | '));

  // 找 training-workspace 相关链接
  const links = await page.locator('a').evaluateAll(els =>
    els.map(el => ({ href: el.getAttribute('href'), text: el.textContent?.trim()?.substring(0, 60) }))
  ).catch(() => []);
  console.log('   页面链接:', JSON.stringify(links.slice(0, 30)));

  console.log('3. 点击 training-workspace 插件...');
  const trainingLink = page.locator('a:has-text("training"), tr:has-text("training"), .v-list-item:has-text("training"), [role="button"]:has-text("training")').first();
  if (await trainingLink.isVisible().catch(() => false)) {
    await trainingLink.click();
    await page.waitForTimeout(3000);
    await page.screenshot({ path: '/tmp/sm-tr-02-training-detail.png', fullPage: true });
    console.log('   URL:', page.url());
  } else {
    console.log('   未找到 training 链接，尝试直接访问...');
    // 尝试各种可能的 URL
    for (const path of ['/plugins/training-workspace', '/plugin/training-workspace', '/training-workspace', '/plugins/training-workspace/overview']) {
      await page.goto('http://127.0.0.1:3000' + path, { waitUntil: 'domcontentloaded', timeout: 10000 }).catch(() => {});
      await page.waitForTimeout(2000);
      const url = page.url();
      if (!url.includes('404') && !url.includes('error')) {
        console.log('   找到页面:', path, '-> URL:', url);
        await page.screenshot({ path: '/tmp/sm-tr-02-training-detail.png', fullPage: true });
        break;
      }
    }
  }

  console.log('4. 在 training-workspace 页面查找工作区列表...');
  const bodyText = await page.textContent('body').catch(() => '');
  console.log('   页面含"工作区":', bodyText.includes('工作区'));
  console.log('   页面含"workspace":', bodyText.toLowerCase().includes('workspace'));
  console.log('   页面含"stop_notice":', bodyText.includes('stop_notice') || bodyText.includes('倒计时'));
  console.log('   页面含"创建":', bodyText.includes('创建'));

  // 获取页面所有按钮
  const buttons = await page.locator('button, .v-btn, a.v-btn').allTextContents().catch(() => []);
  console.log('   按钮:', buttons.slice(0, 20).map(b => b.trim()).join(' | '));

  console.log('5. 截屏当前页面...');
  await page.screenshot({ path: '/tmp/sm-tr-03-current.png', fullPage: true });

  console.log('\n浏览器保持打开 20 秒...');
  await page.waitForTimeout(20000);
  await browser.close();
  console.log('测试完成。');
})();
