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

  console.log('2. 访问 /plugins/training-workspace ...');
  await page.goto('http://127.0.0.1:3000/plugins/training-workspace', { waitUntil: 'domcontentloaded', timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(5000);
  await page.screenshot({ path: '/tmp/sm-detail-01.png', fullPage: true });
  console.log('   URL:', page.url());

  const bodyText = await page.textContent('body').catch(() => '');
  console.log('   含"工作区":', bodyText.includes('工作区'));
  console.log('   含"创建":', bodyText.includes('创建'));
  console.log('   含"新建":', bodyText.includes('新建'));
  console.log('   含"空":', bodyText.includes('空'));
  console.log('   含"Runtime":', bodyText.includes('Runtime'));
  console.log('   含"停止":', bodyText.includes('停止'));
  console.log('   含"启动":', bodyText.includes('启动'));

  const buttons = await page.locator('button, .v-btn, a.v-btn').allTextContents().catch(() => []);
  console.log('   按钮:', buttons.map(b => b.trim()).filter(b => b).slice(0, 20).join(' | '));

  console.log('3. 访问 /plugins/scm-gitea ...');
  await page.goto('http://127.0.0.1:3000/plugins/scm-gitea', { waitUntil: 'domcontentloaded', timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(3000);
  await page.screenshot({ path: '/tmp/sm-detail-02-scm.png', fullPage: true });
  const scmText = await page.textContent('body').catch(() => '');
  console.log('   scm-gitea含"仓库":', scmText.includes('仓库'));
  console.log('   scm-gitea含"Gitea":', scmText.includes('Gitea'));

  console.log('\n浏览器保持打开 20 秒...');
  await page.waitForTimeout(20000);
  await browser.close();
  console.log('测试完成。');
})();
