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
  console.log('   登录后URL:', page.url());

  console.log('2. 进入插件管理页面...');
  await page.goto('http://127.0.0.1:3000/plugins', { waitUntil: 'domcontentloaded', timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(3000);
  await page.screenshot({ path: '/tmp/sm-final-01-plugins.png', fullPage: true });
  const pluginText = await page.textContent('body').catch(() => '');
  console.log('   training-workspace 已启用:', pluginText.includes('training-workspace'));
  console.log('   scm-gitea 已启用:', pluginText.includes('scm-gitea'));
  console.log('   training-core 已启用:', pluginText.includes('training-core'));

  console.log('3. 查找并点击 training-workspace 插件详情...');
  // 在插件列表中找到 training-workspace 行
  const allItems = await page.locator('tr, .v-card, .v-list-item, [role="row"]').allTextContents();
  const trainingItem = allItems.find(t => t.includes('training-workspace') || t.includes('Training Workspace') || t.includes('训练工作区'));
  if (trainingItem) {
    console.log('   找到 training-workspace 行');
    // 点击进入详情
    const row = page.locator(`tr:has-text("training-workspace"), .v-list-item:has-text("training-workspace"), tr:has-text("Training Workspace"), .v-list-item:has-text("训练工作区")`).first();
    if (await row.isVisible().catch(() => false)) {
      await row.click().catch(() => {});
      await page.waitForTimeout(3000);
      await page.screenshot({ path: '/tmp/sm-final-02-training-detail.png', fullPage: true });
      console.log('   详情页URL:', page.url());
    }
  }

  console.log('4. 查找工作区前端页面入口...');
  // 获取页面上所有链接
  const links = await page.locator('a[href]').evaluateAll(els =>
    els.map(el => ({ href: el.getAttribute('href'), text: el.textContent?.trim()?.substring(0, 60) }))
  ).catch(() => []);
  console.log('   链接:', JSON.stringify(links.filter(l => l.href && !l.href.startsWith('http')).slice(0, 20)));

  // 尝试直接访问可能的 workspace 路由
  for (const path of ['/training-workspace', '/plugins/training-workspace', '/workspace', '/training/workspace']) {
    const resp = await page.goto('http://127.0.0.1:3000' + path, { waitUntil: 'domcontentloaded', timeout: 8000 }).catch(() => null);
    if (resp && resp.status() === 200 && !page.url().includes('error') && !page.url().includes('404')) {
      console.log('   找到工作区页面:', path, '-> URL:', page.url());
      await page.waitForTimeout(3000);
      await page.screenshot({ path: '/tmp/sm-final-03-workspace.png', fullPage: true });
      break;
    }
  }

  console.log('5. 检查页面内容...');
  const bodyText = await page.textContent('body').catch(() => '');
  console.log('   含"工作区":', bodyText.includes('工作区'));
  console.log('   含"创建":', bodyText.includes('创建'));
  console.log('   含"停止":', bodyText.includes('停止'));
  console.log('   含"倒计时":', bodyText.includes('倒计时'));

  console.log('\n浏览器保持打开 20 秒...');
  await page.waitForTimeout(20000);
  await browser.close();
  console.log('测试完成。');
})();
