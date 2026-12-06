const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({ headless: false });
  const context = await browser.newContext({ locale: 'zh-CN', viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();

  // 登录获取 token
  console.log('1. 登录...');
  await page.goto('http://127.0.0.1:3000/', { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.locator('input[type="text"], input[name="username"]').first().fill('admin');
  await page.locator('input[type="password"]').first().fill('G}>~GxRy+*:\\F,UQ');
  await page.locator('button[type="submit"]').first().click();
  await page.waitForTimeout(5000);

  // 从 localStorage 获取 token
  const tokenData = await page.evaluate(() => {
    const raw = localStorage.getItem('token') || localStorage.getItem('auth') || localStorage.getItem('access_token');
    return raw;
  });
  console.log('   token from localStorage:', tokenData ? tokenData.substring(0, 50) : 'NOT FOUND');

  // 也尝试从 cookie 获取
  const cookies = await context.cookies();
  console.log('   cookies:', cookies.map(c => c.name).join(','));

  console.log('2. 导航到代码工作区页面...');
  await page.goto('http://127.0.0.1:3000/training-workspace', { waitUntil: 'domcontentloaded', timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(5000);
  await page.screenshot({ path: '/tmp/sm-create-01-workspace.png', fullPage: true });
  console.log('   URL:', page.url());

  // 获取页面上的按钮
  const buttons = await page.locator('button, .v-btn, a.v-btn').allTextContents().catch(() => []);
  console.log('   按钮:', buttons.map(b => b.trim()).filter(b => b).slice(0, 15).join(' | '));

  // 获取页面文本
  const bodyText = await page.textContent('body').catch(() => '');
  console.log('   含"工作区":', bodyText.includes('工作区'));
  console.log('   含"创建":', bodyText.includes('创建'));
  console.log('   含"新建":', bodyText.includes('新建'));
  console.log('   含"empty"或"空":', bodyText.includes('空') || bodyText.includes('empty'));
  console.log('   含"Runtime":', bodyText.includes('Runtime') || bodyText.includes('runtime'));

  console.log('3. 尝试查找并点击"创建"或"新建"按钮...');
  const createBtn = page.locator('button:has-text("创建"), button:has-text("新建"), .v-btn:has-text("创建"), .v-btn:has-text("新建"), button:has-text("Create"), [aria-label*="create"]').first();
  if (await createBtn.isVisible().catch(() => false)) {
    console.log('   找到创建按钮，点击...');
    await createBtn.click();
    await page.waitForTimeout(3000);
    await page.screenshot({ path: '/tmp/sm-create-02-create-dialog.png', fullPage: true });
    console.log('   截屏: create dialog');

    // 检查对话框内容
    const dialogText = await page.textContent('body').catch(() => '');
    console.log('   对话框含"项目":', dialogText.includes('项目'));
    console.log('   对话框含"名称":', dialogText.includes('名称'));
    console.log('   对话框含"镜像":', dialogText.includes('镜像') || dialogText.includes('image'));
  } else {
    console.log('   未找到创建按钮');
  }

  console.log('\n浏览器保持打开 20 秒...');
  await page.waitForTimeout(20000);
  await browser.close();
  console.log('测试完成。');
})();
