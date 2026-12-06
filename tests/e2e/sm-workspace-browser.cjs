const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({ headless: false });
  const context = await browser.newContext({
    locale: 'zh-CN',
    viewport: { width: 1440, height: 900 },
  });
  const page = await context.newPage();

  console.log('1. 访问前端登录页...');
  await page.goto('http://127.0.0.1:3000/', { waitUntil: 'networkidle', timeout: 30000 });

  console.log('2. 登录...');
  const usernameInput = await page.locator('input[type="text"], input[name="username"]').first();
  const passwordInput = await page.locator('input[type="password"]').first();
  await usernameInput.fill('admin');
  await passwordInput.fill('G}>~GxRy+*:\\F,UQ');
  const loginBtn = page.locator('button[type="submit"]').first();
  await loginBtn.click();
  await page.waitForTimeout(5000);
  await page.screenshot({ path: '/tmp/sm-ws-01-dashboard.png', fullPage: true });
  console.log('   登录后URL:', page.url());
  console.log('   截屏: /tmp/sm-ws-01-dashboard.png');

  console.log('3. 查找工作区菜单...');
  // 查找侧边栏菜单项
  const navItems = await page.locator('a, .v-list-item, .nav-item').allTextContents();
  console.log('   导航项:', navItems.slice(0, 20).join(' | '));

  // 尝试点击工作区相关菜单
  const workspaceLink = page.locator('a:has-text("工作区"), a:has-text("workspace"), .v-list-item:has-text("工作区")').first();
  if (await workspaceLink.isVisible().catch(() => false)) {
    console.log('   找到工作区菜单，点击...');
    await workspaceLink.click();
    await page.waitForTimeout(3000);
    await page.screenshot({ path: '/tmp/sm-ws-02-workspace.png', fullPage: true });
    console.log('   截屏: /tmp/sm-ws-02-workspace.png');
    console.log('   当前URL:', page.url());
  } else {
    console.log('   未找到工作区菜单，尝试直接访问URL...');
    await page.goto('http://127.0.0.1:3000/workspace', { waitUntil: 'networkidle', timeout: 15000 }).catch(() => {});
    await page.screenshot({ path: '/tmp/sm-ws-02-workspace.png', fullPage: true });
    console.log('   截屏: /tmp/sm-ws-02-workspace.png');
    console.log('   当前URL:', page.url());
  }

  console.log('4. 检查页面文本中是否有 stop_notice / 倒计时相关...');
  const pageText = await page.textContent('body').catch(() => '');
  const hasStopNotice = pageText.includes('倒计时') || pageText.includes('stop_notice') || pageText.includes('countdown');
  console.log('   页面含倒计时相关文本:', hasStopNotice);

  console.log('5. 检查导航完整菜单...');
  // 获取所有可点击的导航链接
  const allLinks = await page.locator('a[href]').evaluateAll(els => 
    els.map(el => ({ href: el.getAttribute('href'), text: el.textContent?.trim()?.substring(0, 40) }))
  ).catch(() => []);
  console.log('   所有链接:', JSON.stringify(allLinks.slice(0, 30)));

  console.log('\n浏览器保持打开 20 秒...');
  await page.waitForTimeout(20000);
  await browser.close();
  console.log('测试完成。');
})();
