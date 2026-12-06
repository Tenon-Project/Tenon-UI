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

  console.log('2. 访问插件管理页面...');
  await page.goto('http://127.0.0.1:3000/plugins', { waitUntil: 'domcontentloaded', timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(3000);
  await page.screenshot({ path: '/tmp/sm-plugins-01.png', fullPage: true });
  console.log('   URL:', page.url());
  const bodyText = await page.textContent('body').catch(() => '');
  console.log('   含 training-workspace:', bodyText.includes('training-workspace') || bodyText.includes('训练工作区'));
  console.log('   含 scm-gitea:', bodyText.includes('scm-gitea') || bodyText.includes('Gitea'));

  console.log('3. 访问调度任务页面...');
  await page.goto('http://127.0.0.1:3000/admin/scheduler/jobs', { waitUntil: 'domcontentloaded', timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(3000);
  await page.screenshot({ path: '/tmp/sm-plugins-02-scheduler.png', fullPage: true });
  const schedulerText = await page.textContent('body').catch(() => '');
  console.log('   含 credential-revocation:', schedulerText.includes('credential'));
  console.log('   含 deploy-key:', schedulerText.includes('deploy'));
  console.log('   含 pat-revocation:', schedulerText.includes('pat'));

  console.log('4. 访问设置页面...');
  await page.goto('http://127.0.0.1:3000/admin/settings', { waitUntil: 'domcontentloaded', timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(3000);
  await page.screenshot({ path: '/tmp/sm-plugins-03-settings.png', fullPage: true });

  console.log('\n浏览器保持打开 15 秒...');
  await page.waitForTimeout(15000);
  await browser.close();
  console.log('测试完成。');
})();
