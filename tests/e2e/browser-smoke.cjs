// 非无头 Playwright 浏览器测试：访问 Tenon 前端登录页
const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({ headless: false });
  const context = await browser.newContext({
    locale: 'zh-CN',
    viewport: { width: 1440, height: 900 },
  });
  const page = await context.newPage();

  console.log('1. 访问前端首页...');
  await page.goto('http://127.0.0.1:3000/', { waitUntil: 'networkidle', timeout: 30000 });
  await page.screenshot({ path: '/tmp/sm-browser-01-home.png', fullPage: true });
  console.log('   截屏: /tmp/sm-browser-01-home.png');
  console.log('   页面标题:', await page.title());

  console.log('2. 查找登录表单...');
  // 尝试找到登录表单
  const usernameInput = await page.locator('input[type="text"], input[name="username"], input[placeholder*="用户"], input[placeholder*="user" i]').first();
  const passwordInput = await page.locator('input[type="password"]').first();
  
  if (await usernameInput.isVisible() && await passwordInput.isVisible()) {
    console.log('   找到登录表单');
    
    console.log('3. 输入管理员凭据...');
    await usernameInput.fill('admin');
    await passwordInput.fill('G}>~GxRy+*:\\F,UQ');
    await page.screenshot({ path: '/tmp/sm-browser-02-login-filled.png', fullPage: true });
    console.log('   截屏: /tmp/sm-browser-02-login-filled.png');
    
    console.log('4. 点击登录按钮...');
    const loginBtn = page.locator('button[type="submit"], button:has-text("登录"), button:has-text("Login"), button:has-text("登 录")').first();
    if (await loginBtn.isVisible()) {
      await loginBtn.click();
      await page.waitForTimeout(3000);
      await page.screenshot({ path: '/tmp/sm-browser-03-after-login.png', fullPage: true });
      console.log('   截屏: /tmp/sm-browser-03-after-login.png');
      console.log('   当前URL:', page.url());
    }
  } else {
    console.log('   未找到标准登录表单，尝试查找其他入口...');
    await page.screenshot({ path: '/tmp/sm-browser-02-no-login-form.png', fullPage: true });
  }

  console.log('5. 查找工作区相关页面...');
  // 尝试导航到工作区页面
  await page.goto('http://127.0.0.1:3000/', { waitUntil: 'networkidle', timeout: 15000 }).catch(() => {});
  await page.screenshot({ path: '/tmp/sm-browser-04-dashboard.png', fullPage: true });
  console.log('   截屏: /tmp/sm-browser-04-dashboard.png');

  console.log('\n浏览器保持打开 30 秒供查看...');
  await page.waitForTimeout(30000);
  await browser.close();
  console.log('测试完成。');
})();
