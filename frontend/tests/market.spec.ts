import { expect, test, type Page } from '@playwright/test';
const password = process.env.E2E_PASSWORD!;
async function local(page: Page) {
  await page.route('https://tile.openstreetmap.org/**', (route) => route.abort());
  page.on('pageerror', (e) => {
    throw e;
  });
}
async function signup(page: Page, seller = false) {
  await page.goto('/auth?mode=' + (seller ? 'seller' : 'register'));
  await page.locator('[name=name]').fill(seller ? 'QA seller' : 'QA buyer');
  await page.locator('[name=email]').fill((seller ? 'seller' : 'buyer') + '@example.org');
  await page.locator('[name=password]').fill(password);
  await page.getByRole('button', { name: 'Зарегистрироваться' }).click();
  await expect(page).toHaveURL(seller ? /\/sell$/ : /\/account$/);
}
test('mobile filters, pagination, detail and clustered map', async ({ page }) => {
  await local(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.locator('.card')).toHaveCount(12);
  await page.getByLabel('Количество комнат').selectOption('2');
  await page.getByRole('button', { name: 'Фильтры', exact: true }).click();
  await page.getByRole('combobox', { name: 'Район', exact: true }).selectOption('Алмалинский район');
  await page.getByLabel('Цена до, ₸').fill('50000000');
  await page.getByRole('button', { name: 'Применить фильтры' }).click();
  await expect(page.locator('.card').first()).toContainText('Алмалинский район');
  await page.getByLabel('Сортировка').selectOption('low');
  await page.getByLabel('Следующая страница').click();
  await expect(page).toHaveURL(/page=2/);
  await page.locator('.details').first().click();
  await page.locator('#full-map-link').click();
  await expect(page.locator('.preview')).toBeVisible();
  await page.locator('.map-link').first().click();
  await expect(page.locator('h1')).toContainText('2-комнатная');
  await page.goto('/map');
  await page.locator('.bundle').first().click();
  await expect(page.getByRole('button', { name: /Фильтры/ })).toBeVisible();
  await page.getByRole('button', { name: /Фильтры/ }).click();
  await page.getByRole('combobox', { name: 'Комнат', exact: true }).selectOption('7');
  await expect(page.locator('.map-result b')).toHaveText('1 на карте');
  await page.getByRole('button', { name: 'Посмотреть на карте' }).click();
  await page.locator('.price-marker').first().click();
  await expect(page.locator('.preview')).toContainText('7-комн.');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
});

test('seller submits, admin approves, buyer favorites and sends an inquiry', async ({
  page: seller,
  browser,
}) => {
  const admin = await browser.newPage(),
    buyer = await browser.newPage();
  for (const p of [seller, admin, buyer]) await local(p);
  await signup(seller, true);
  for (const [field, value] of Object.entries({
    title: 'QA проверка публикации',
    description: 'Тест в изолированной схеме',
    price: '34000000',
    area: '55',
    rooms: '2',
    year: '2016',
    floor: '2',
    floors: '7',
  }))
    await seller.locator('[name=' + field + ']').fill(value);
  for (const name of ['building', 'renovation', 'furniture', 'bathroom', 'mortgage'])
    await seller.locator('[name=' + name + ']').selectOption({ index: 1 });
  await Promise.all([
    seller.waitForResponse((r) => r.url().includes('/locate?')),
    seller.locator('.picker').click({ position: { x: 170, y: 140 } }),
  ]);
  await seller.locator('[name=district]').selectOption({ index: 1 });
  await seller.locator('[name=microdistrict]').fill('QA');
  // This public panorama is only an upload fixture. The server uses a disposable database schema.
  await seller.locator('[type=file]').setInputFiles(['public/almaty.webp', 'public/almaty.webp']);
  await seller.getByLabel('Обложка 2').click();
  await seller.getByRole('button', { name: 'Отправить на проверку' }).click();
  await expect(seller.locator('.manage-row .badge')).toHaveText('На проверке');
  await admin.goto('/auth');
  await admin.locator('[name=email]').fill('admin@example.org');
  await admin.locator('[name=password]').fill(password);
  await admin.getByRole('main').getByRole('button', { name: 'Войти', exact: true }).click();
  await expect(admin.locator('.chart')).toHaveCount(6);
  await admin.getByRole('button', { name: 'На проверке', exact: true }).click();
  await admin.getByRole('button', { name: 'Одобрить' }).click();
  await expect(admin.locator('.manage-row')).toHaveCount(0);
  await signup(buyer);
  await buyer.goto('/catalog?source=seller');
  await expect(buyer.locator('.card')).toHaveCount(1);
  await buyer.locator('.like').click();
  await expect(buyer.locator('.liked')).toBeVisible();
  await buyer.reload();
  await expect(buyer.locator('.liked')).toBeVisible();
  await buyer.locator('.details').click();
  await buyer.getByRole('button', { name: 'Следующее фото' }).click();
  await expect(buyer.locator('.photo-note').first()).toHaveText('2 / 2');
  await buyer.getByLabel('Развернуть фото').click();
  await expect(buyer.locator('.lightbox')).toBeVisible();
  await buyer.keyboard.press('Escape');
  await buyer.getByRole('button', { name: 'Написать продавцу' }).click();
  await buyer.locator('textarea').fill('Когда можно посмотреть?');
  await buyer.getByRole('button', { name: 'Отправить', exact: true }).click();
  await expect(buyer.getByText('Сообщение отправлено продавцу')).toBeVisible();
  await seller.getByRole('button', { name: 'Сообщения' }).click();
  await seller.locator('textarea').fill('Завтра');
  await seller.getByRole('button', { name: 'Отправить ответ' }).click();
  await expect(seller.locator('.reply')).toContainText('Завтра');
  await buyer.goto('/account?tab=messages');
  await expect(buyer.locator('.reply')).toContainText('Завтра');
  await buyer.goto('/admin');
  await expect(buyer.locator('.empty')).toContainText('недоступен');
  await admin.close();
  await buyer.close();
});
