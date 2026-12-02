import { chromium, expect } from '@playwright/test';
import { readFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
const root = path.resolve('../AsuVPApp.Server/wwwroot');
const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, locale: 'ru-RU' });
const requests = [];
const errors = [];
page.on('pageerror', error => errors.push(error.message));
const accessTokenExpiresAt = new Date(Date.now() + 5 * 60_000).toISOString();
let tokenExpired = false;
let sessionRefreshes = 0;
let allowed = true, fail = false;
const drafts = new Map();
const reviews = new Map();
const rows = Array.from({ length: 25 }, (_, i) => ({ id: 'calc-' + i, date: '2026-11-16T12:00:00', createdOn: '2026-11-16T10:00:00',
  stationFrom: 'Москва ' + (i + 1), stationTo: 'Казань', countryFrom: 'Россия', countryTo: 'Россия', carKind: 'Крытый вагон',
  freight: 'Зерно', groupType: 'Повагонная', transferType: 'Внутреннее сообщение', weight: 68, distance: 812,
  amount: 125000.25 + i, note: 'Примечание расчёта', status: 1, matrixNumber: 'М-10', agreements: i === 0 ? [
    { agreementId: 'agreement-1', agreementNumber: 'Д-123', agreementDate: '2026-01-01', agreementName: 'Договор организации перевозок' },
    { agreementId: 'agreement-2', agreementNumber: 'Д-124', agreementDate: '2026-02-01', agreementName: 'Договор с экспедитором' }
  ] : [] }));
try {
  await page.clock.install();
  await page.route('https://localhost:8444/**', async route => {
    const url = new URL(route.request().url());
    if (url.pathname === '/auth/session') return route.fulfill({ json: { authenticated: true, userId: 'fixture', name: 'Проверка', roles: [], csrfToken: 'fixture', accessTokenExpiresAt } });
    if (url.pathname === '/auth/activity') {
      expect(route.request().headers()['x-csrf-token']).toBe('fixture');
      sessionRefreshes++;
      tokenExpired = false;
      return route.fulfill({ json: { accessTokenExpiresAt: new Date(Date.now() + 30 * 60_000).toISOString() } });
    }
    if (tokenExpired && url.pathname.startsWith('/bff/')) return route.fulfill({ status: 401 });
    if (url.pathname === '/bff/access/me') return route.fulfill({ json: { isAdministrator: false, permissions: {
      precalculations: { view: allowed, edit: false, delete: false }, 'contracts.client': { view: true },
    } } });
    if (url.pathname === '/bff/agreements') return route.fulfill({ json: [
      { id: 'agreement-1', agreementNumber: 'Д-123', agreementName: 'Договор организации перевозок', isActive: true },
    ] });
    if (url.pathname === '/bff/agreements/operational-balances') {
      expect(url.searchParams.get('ids')).toBe('agreement-1');
      return route.fulfill({ json: [{ agreementId: 'agreement-1', balance: -0.25 }] });
    }
    if (url.pathname === '/bff/health') return route.fulfill({ json: { status: 'Healthy', checks: {} } });
    if (url.pathname === '/bff/portal/snapshot') return route.fulfill({ json: { notices: [], unreadChat: 0, unreadNotifications: 0 } });
    if (url.pathname === '/bff/rate-approvals/register') return route.fulfill({ json: {
      generation: 'fixture', rows: Array.from(drafts, ([id, card]) => ({ id, card, status: reviews.get(id)?.status ?? 'unsubmitted' })),
    } });
    if (url.pathname === '/bff/rate-approvals/statuses') return route.fulfill({ json: Array.from(reviews, ([id, review]) => ({ id, status: review.status })) });
    const approval = /^\/bff\/rate-approvals\/([\da-f-]+)(?:\/(draft|withdraw))?$/.exec(url.pathname);
    if (approval) {
      const [, id, action] = approval;
      if (action === 'draft') {
        drafts.set(id, route.request().postDataJSON());
        return route.fulfill({ json: { success: true } });
      }
      if (action === 'withdraw') {
        reviews.delete(id);
        return route.fulfill({ json: { success: true } });
      }
      if (route.request().method() === 'POST') {
        const card = route.request().postDataJSON();
        const review = { card, status: 'pending', participants: [] };
        drafts.set(id, card);
        reviews.set(id, review);
      }
      return reviews.has(id) ? route.fulfill({ json: reviews.get(id) }) : route.fulfill({ status: 404 });
    }
    if (url.pathname === '/bff/stations') return route.fulfill({ json: [
      { id: 'station-1', code6: '123456', name: 'Москва', railwayShortName: 'МСК', countryName: 'Россия' },
      { id: 'station-2', code6: '456789', name: 'Минск', railwayShortName: 'БЧ', countryName: 'Беларусь' },
    ] });
    if (url.pathname === '/bff/car-kinds') return route.fulfill({ json: [{ id: 'wagon-95', code: '95', name: 'Зерновозы' }] });
    if (url.pathname === '/bff/shipment-types') return route.fulfill({ json: ['Повагонная', 'Маршрутная'] });
    if (url.pathname === '/bff/etsng') return route.fulfill({ json: [{ id: 'etsng-1', code6: '011005', name: 'Пшеница' }] });
    if (url.pathname === '/bff/gng') return route.fulfill({ json: url.searchParams.get('etsngPrefix') === '011'
      ? [{ id: 'gng-1', code: '10010000', name: 'Пшеница и меслин' }] : [] });
    if (url.pathname === '/bff/precalculations') {
      requests.push(url.searchParams);
      if (fail) return route.fulfill({ status: 503 });
      let items = rows.filter(row => !url.searchParams.get('search') || row.stationFrom.includes(url.searchParams.get('search')));
      items = items.filter(row => (!url.searchParams.get('stationFrom') || row.stationFrom.includes(url.searchParams.get('stationFrom')))
        && (!url.searchParams.get('stationTo') || row.stationTo.includes(url.searchParams.get('stationTo'))));
      if (url.searchParams.get('agreementStatus') === 'without') items = items.filter(row => row.agreements.length === 0);
      if (url.searchParams.get('agreementStatus') === 'with') items = items.filter(row => row.agreements.length > 0);
      if (url.searchParams.get('agreement')) items = items.filter(row => row.agreements.some(a => (a.agreementName + ' ' + a.agreementNumber).includes(url.searchParams.get('agreement'))));
      if (url.searchParams.get('from') > '2026-11-16') items = [];
      if (url.searchParams.get('sort') === 'amountDesc') items.reverse();
      const p = Number(url.searchParams.get('page'));
      return route.fulfill({ headers: { 'Server-Timing': 'db;dur=25.00' }, json: { items: items.slice((p - 1) * 20, p * 20), totalCount: items.length, page: p, pageSize: 20 } });
    }
    if (url.pathname.startsWith('/bff/')) return route.fulfill({ json: [] });
    const file = url.pathname.startsWith('/assets/') ? path.join(root, url.pathname) : path.join(root, 'index.html');
    return route.fulfill({ body: await readFile(file), contentType: file.endsWith('.js') ? 'text/javascript' : file.endsWith('.css') ? 'text/css' : 'text/html' });
  });
  await page.goto('https://localhost:8444/settlements/tariff-calculator');
  await expect(page.locator('.tariff-card')).toHaveCount(20);
  await expect(page.locator('.tariff-card').first()).toContainText('125 000,25 ₽');
  await expect(page.locator('.tariff-card').first().locator('.tariff-agreements p')).toHaveText(['Договор организации перевозок', 'Договор с экспедитором']);
  await expect(page.locator('.tariff-card').nth(1)).toContainText('Договор не указан');
  await page.getByRole('button', { name: 'Взаиморасчеты', exact: true }).click();
  await expect(page.getByRole('link', { name: 'Запрос ставки на перевозку' })).toBeVisible();
  await expect(page.getByText('Заказы', { exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Развернуть расчёт' }).first().click();
  await expect(page.locator('.tariff-card').first()).toContainText('Примечание расчёта');
  await page.locator('.tariff-title').first().click();
  const detail = page.getByRole('dialog', { name: 'Просмотр расчёта' });
  await expect(detail).toContainText('М-10');
  await expect(detail.locator('.tariff-agreements')).not.toContainText('Д-123 от');
  await expect(detail).toContainText('Договор организации перевозок');
  await page.keyboard.press('Escape');
  await expect(detail).toHaveCount(0);
  await page.getByRole('button', { name: 'Следующая страница' }).click();
  await expect(page.locator('.tariff-card')).toHaveCount(5);
  await expect(page.locator('.contracts-pagination')).toContainText('21–25');
  await page.getByRole('combobox', { name: 'Сортировка расчётов' }).selectOption('amountDesc');
  await expect(page.locator('.tariff-title').first()).toHaveText('Москва 25 → Казань');
  await page.getByRole('textbox', { name: 'Поиск расчётов' }).fill('Москва 25');
  await expect(page.locator('.tariff-card')).toHaveCount(1);
  await page.getByRole('button', { name: 'Очистить поиск' }).click();
  await expect(page.locator('.tariff-card')).toHaveCount(20);
  await page.getByRole('button', { name: /^Фильтр/ }).click();
  await page.getByLabel('Дата расчёта с', { exact: true }).fill('2026-11-16');
  await page.getByLabel('Дата расчёта по', { exact: true }).fill('2026-11-16');
  await page.getByRole('button', { name: 'Применить' }).click();
  await expect.poll(() => requests.at(-1).get('from')).toBe('2026-11-16');
  await expect(page.locator('.tariff-card')).toHaveCount(20);
  const count = requests.length;
  await page.getByRole('button', { name: /^Фильтр/ }).click();
  await page.getByRole('button', { name: 'Применить' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(requests.length).toBe(count);
  await page.getByRole('button', { name: /^Фильтр/ }).click();
  await page.getByLabel('Станция отправления', { exact: true }).fill('Москва 25');
  await page.getByLabel('Станция назначения', { exact: true }).fill('Казань');
  await page.getByRole('button', { name: 'Применить' }).click();
  await expect(page.locator('.tariff-card')).toHaveCount(1);
  expect(requests.at(-1).get('stationFrom')).toBe('Москва 25');
  expect(requests.at(-1).get('stationTo')).toBe('Казань');
  await expect(page.locator('.contracts-active-filters')).toContainText('Отправление: Москва 25');
  await expect(page.locator('.contracts-active-filters')).toContainText('Назначение: Казань');
  const stationCount = requests.length;
  await page.getByRole('button', { name: /^Фильтр/ }).click();
  await page.getByRole('button', { name: 'Применить' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(requests.length).toBe(stationCount);
  await page.getByRole('button', { name: 'Сбросить фильтр', exact: true }).click();
  await expect(page.locator('.tariff-card')).toHaveCount(20);
  await page.getByRole('button', { name: /^Фильтр/ }).click();
  await page.getByLabel('Договор', { exact: true }).fill('организации');
  await page.getByRole('button', { name: 'Применить' }).click();
  await expect(page.locator('.tariff-card')).toHaveCount(1);
  expect(requests.at(-1).get('agreement')).toBe('организации');
  const agreementRequests = requests.length;
  await page.getByRole('button', { name: /^Фильтр/ }).click();
  await page.getByRole('button', { name: 'Применить' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(requests.length).toBe(agreementRequests);
  await page.getByRole('button', { name: /^Фильтр/ }).click();
  await page.getByLabel('Наличие договора', { exact: true }).selectOption('without');
  await expect(page.getByLabel('Договор', { exact: true })).toBeDisabled();
  await expect(page.getByLabel('Договор', { exact: true })).toHaveValue('');
  await page.getByRole('button', { name: 'Применить' }).click();
  await expect(page.locator('.tariff-card')).toHaveCount(20);
  await expect(page.locator('.tariff-agreements').first()).toHaveText('Договор не указан');
  expect(requests.at(-1).get('agreementStatus')).toBe('without');
  expect(requests.at(-1).get('agreement')).toBeNull();
  await expect(page.locator('.contracts-pagination')).toContainText('из 24');
  await page.getByRole('button', { name: /^Фильтр/ }).click();
  await page.getByLabel('Наличие договора', { exact: true }).selectOption('with');
  await page.getByRole('button', { name: 'Применить' }).click();
  await expect(page.locator('.tariff-card')).toHaveCount(1);
  await page.getByRole('button', { name: 'Сбросить фильтр', exact: true }).click();
  await expect(page.locator('.tariff-card')).toHaveCount(20);
  await page.getByRole('button', { name: 'Статистика запроса', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Статистика последнего запроса' })).toContainText('0,025 с');
  await page.keyboard.press('Escape');
  await mkdir('artifacts', { recursive: true });
  await page.screenshot({ path: 'artifacts/precalculations-desktop.png', fullPage: false });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator('.tariff-card').first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: 'artifacts/precalculations-mobile.png', fullPage: false });
  fail = true;
  await page.getByRole('button', { name: 'Обновить', exact: true }).click();
  await expect(page.getByRole('alert')).toBeVisible();
  fail = false;
  await page.getByRole('button', { name: 'Повторить', exact: true }).click();
  await expect(page.locator('.tariff-card')).toHaveCount(20);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.getByRole('button', { name: 'Добавить', exact: true }).click();
  const form = page.getByRole('dialog', { name: 'Запрос ставки на перевозку', exact: true });
  const calculationDate = form.getByLabel('Расчёт на дату', { exact: true });
  const moscowDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Moscow' });
  const today = moscowDate.format(new Date());
  const todayText = today.split('-').reverse().join('.');
  const tomorrow = new Date(today + 'T12:00:00Z');
  tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
  const tomorrowText = moscowDate.format(tomorrow).split('-').reverse().join('.');
  await expect(calculationDate).toHaveValue(todayText);
  await expect(form.getByLabel('Выбрать дату расчёта в календаре')).toHaveAttribute('min', today);
  await calculationDate.fill('01.01.2000');
  await calculationDate.blur();
  await expect(form.getByText('Дата расчёта не может быть раньше сегодняшней.')).toBeVisible();
  await calculationDate.fill(todayText);
  await calculationDate.blur();
  await expect(form.getByText('Сведения о грузе')).toHaveCount(0);
  await expect(form.getByText('Параметры маршрута')).toBeVisible();
  const calculate = form.getByRole('button', { name: 'Рассчитать', exact: true });
  await calculate.click();
  await expect(form.getByRole('alert')).toHaveText('Заполните все параметры перевозки');
  await expect(form.getByLabel('Вагонов', { exact: true })).toHaveAttribute('aria-invalid', 'true');
  const lookup = name => form.getByRole('button', { name: new RegExp('^' + name + ' ') }).first();
  const balanceButton = form.getByRole('button', { name: 'Сальдо, СИВ и рентабельность' });
  await expect(balanceButton).toBeDisabled();
  await expect(form.getByRole('region', { name: 'Сальдо по договору' })).toHaveCount(0);
  await lookup('Договор').click();
  const agreementPicker = page.getByRole('dialog', { name: 'Выбор договора' });
  await agreementPicker.getByRole('button', { name: /Д-123/ }).click();
  await agreementPicker.getByRole('button', { name: 'Выбрать', exact: true }).click();
  await expect(form.getByRole('region', { name: 'Сальдо по договору' })).toContainText('−0,25 ₽');
  const choose = async (field, option) => {
    await lookup(field).click();
    const picker = page.locator('dialog.agreement-picker[open]');
    await expect(picker.getByRole('searchbox')).toBeFocused();
    await picker.getByRole('button', { name: option, exact: true }).click();
    await picker.getByRole('button', { name: 'Выбрать', exact: true }).click();
  };
  await expect(lookup('Страна отправления')).toBeDisabled();
  await expect(lookup('Страна назначения')).toBeDisabled();
  await expect(lookup('ГНГ')).toBeDisabled();
  await choose('Станция отправления', '123456 · Москва · МСК');
  await expect(lookup('Страна отправления')).toHaveText('Россия');
  await expect(lookup('Страна отправления').locator('xpath=ancestor::div[@aria-invalid][1]')).toHaveAttribute('aria-invalid', 'false');
  await choose('Станция отправления', '456789 · Минск · БЧ');
  await expect(lookup('Страна отправления')).toHaveText('Беларусь');
  await choose('Станция назначения', '123456 · Москва · МСК');
  await expect(lookup('Страна назначения')).toHaveText('Россия');
  await choose('ЕТСНГ', '011005 · Пшеница');
  await choose('ГНГ', '10010000 · Пшеница и меслин');
  await form.getByRole('button', { name: 'Очистить поле «ЕТСНГ»' }).click();
  await expect(lookup('ГНГ')).toBeDisabled();
  await expect(lookup('ГНГ')).toHaveText('Выбрать груз ГНГ');
  await choose('ЕТСНГ', '011005 · Пшеница');
  await expect(lookup('Род подвижного состава')).toHaveText('Зерновозы · 95');
  await choose('Род подвижного состава', 'Зерновозы · 95');
  await choose('Вид отправки', 'Маршрутная');
  await expect(lookup('Вид отправки')).toHaveText('Маршрутная');
  for (const label of ['Расчётный вес, т', 'Вагонов']) {
    const input = form.getByLabel(label, { exact: true });
    await input.fill('0');
    await expect(input).toHaveValue('');
    await input.fill('12.5');
    await expect(input).toHaveValue('');
    await input.fill('1234567');
    await expect(input).toHaveValue('1\u00a0234\u00a0567');
  }
  await expect(form.getByText('Базовый тариф')).toHaveCount(0);
  await expect(form.getByRole('alert')).toHaveCount(0);
  await calculate.click();
  const number = Number((await form.getByRole('status').textContent()).match(/\d+/)?.[0]);
  expect(number).toBeGreaterThanOrEqual(100000);
  expect(number).toBeLessThanOrEqual(1000000);
  await expect(form.getByText('Базовый тариф', { exact: true })).toBeVisible();
  await balanceButton.click();
  const balanceDialog = page.getByRole('dialog', { name: 'Сальдо, СИВ и рентабельность' });
  await expect(balanceDialog).toBeVisible();
  await expect(balanceDialog.getByText('С учётом перевозки', { exact: true })).toHaveCount(2);
  for (const selector of [
    '.request-balance-card > div:first-child strong, .request-trip-metrics > div:first-child strong',
    '.request-balance-after-transport strong, .request-trip-metrics > div:last-child strong',
  ]) {
    const bottoms = await balanceDialog.locator(selector).evaluateAll(elements =>
      elements.map(element => element.getBoundingClientRect().bottom));
    expect(bottoms).toHaveLength(3);
    expect(Math.max(...bottoms) - Math.min(...bottoms)).toBeLessThan(1);
  }
  const siv = Number((await balanceDialog.locator('.request-trip-metrics strong').first().textContent()).replace(/[^0-9]/g, '')) / 100;
  expect(siv).toBeGreaterThanOrEqual(200);
  expect(siv).toBeLessThanOrEqual(400);
  await expect(balanceDialog.getByText('Рентабельность перевозки').locator('..')).toHaveAttribute('title', /продолжительность рейса × вес/);
  await page.keyboard.press('Escape');
  await expect(balanceDialog).toHaveCount(0);
  await expect(form).toBeVisible();
  const [tariffDiscountBox, sumBox, discountedTariffBox, totalBox] = await Promise.all(
    ['.request-tariff-discount', '.request-discount-sum', '.request-discounted-tariff', '.request-final-cost']
      .map(selector => form.locator(selector).boundingBox()),
  );
  expect(sumBox.y).toBe(tariffDiscountBox.y);
  expect(sumBox.x).toBeGreaterThan(tariffDiscountBox.x);
  expect(discountedTariffBox.y).toBeGreaterThan(tariffDiscountBox.y);
  expect(totalBox.y).toBe(discountedTariffBox.y);
  expect(totalBox.x).toBe(sumBox.x);
  const approvalBox = await form.getByRole('button', { name: 'Согласовать скидку' }).boundingBox();
  expect(approvalBox.x).toBeGreaterThan(sumBox.x + sumBox.width);
  expect(Math.abs((approvalBox.y + approvalBox.height / 2) - (sumBox.y + totalBox.y + totalBox.height) / 2)).toBeLessThan(1);
  expect(discountedTariffBox.x).toBe(tariffDiscountBox.x);
  for (const box of [sumBox, discountedTariffBox, totalBox]) {
    expect(Math.abs(box.width - tariffDiscountBox.width)).toBeLessThan(1);
    expect(Math.abs(box.height - tariffDiscountBox.height)).toBeLessThan(1);
  }
  const amount = async label => {
    const text = await form.locator('.request-costs > div').filter({ has: page.getByText(label, { exact: true }) }).locator('strong').textContent();
    expect(text).toMatch(/,\d{2} ₽$/);
    return BigInt(text.replace(/[^0-9]/g, ''));
  };
  const base = await amount('Базовый тариф');
  expect(base >= 100000n && base <= 1000000n).toBe(true);
  expect(await amount('Стоимость до скидки')).toBe(base * 1234567n);
  const discount = form.getByLabel('Размер скидки, %');
  await discount.fill('12,5');
  const discountAmount = (base * 125n + 500n) / 1000n;
  expect(await amount('Скидка тарифа')).toBe(discountAmount);
  expect(await amount('Базовый тариф с учётом скидки')).toBe(base - discountAmount);
  expect(await amount('Сумма скидки')).toBe((base - discountAmount) * 1234567n);
  expect(await amount('Итоговая стоимость')).toBe((base - discountAmount) * 1234567n);
  const totalAfterDiscount = await amount('Итоговая стоимость');
  const readKopecks = text => (text.trim().startsWith('−') ? -1n : 1n) * BigInt(text.replace(/[^0-9]/g, ''));
  const balanceBox = form.getByRole('region', { name: 'Сальдо по договору' });
  expect((await balanceBox.locator('.request-balance-after-transport strong').allTextContents()).map(readKopecks))
    .toEqual([-25n - totalAfterDiscount, 300000000n - 25n - totalAfterDiscount]);
  const profitabilityDivisor = 200n * 20n * 1234567n;
  const profitability = await balanceBox.locator('.request-trip-metrics strong').last().textContent();
  expect(readKopecks(profitability)).toBe((totalAfterDiscount * 199n + profitabilityDivisor / 2n) / profitabilityDivisor);
  await discount.fill('-1');
  await expect(discount).toHaveValue('12,5');
  await discount.fill('12,55');
  await expect(discount).toHaveValue('12,5');
  await form.getByRole('button', { name: 'Увеличить скидку на 1 процентный пункт' }).click();
  await expect(discount).toHaveValue('13,5');
  await discount.press('ArrowDown');
  await expect(discount).toHaveValue('12,5');
  await discount.fill('0,5');
  await form.getByRole('button', { name: 'Уменьшить скидку на 1 процентный пункт' }).click();
  await expect(discount).toHaveValue('0,0');
  await discount.fill('12,5');
  await form.getByLabel('Расчётный вес, т', { exact: true }).fill('1');
  expect(await amount('Стоимость до скидки')).toBe(base);
  expect(await amount('Скидка тарифа')).toBe(discountAmount);
  expect(await amount('Итоговая стоимость')).toBe(base - discountAmount);
  await discount.fill('200');
  await expect(discount).toHaveValue('12,5');
  expect(await amount('Итоговая стоимость')).toBe(base - discountAmount);
  await discount.fill('99,5');
  await form.getByRole('button', { name: 'Увеличить скидку на 1 процентный пункт' }).click();
  await expect(discount).toHaveValue('99,5');
  await discount.press('ArrowUp');
  await expect(discount).toHaveValue('99,5');
  await discount.fill('100');
  await discount.blur();
  await expect(discount).toHaveValue('100,0');
  expect(await amount('Итоговая стоимость')).toBe(0n);
  const confirmation = page.getByRole('dialog', { name: 'Сброс расчёта ставки' });
  const picker = page.getByRole('dialog', { name: 'Выбор станции' });
  await expect(form.locator('.request-calculation-number')).toHaveCSS('font-weight', '700');
  await calculationDate.fill(tomorrowText);
  await calculationDate.blur();
  await confirmation.getByRole('button', { name: 'Отмена', exact: true }).click();
  await expect(calculationDate).toHaveValue(todayText);
  await expect(form.getByRole('status')).toContainText(String(number));
  await choose('Станция отправления', '456789 · Минск · БЧ');
  await expect(confirmation).toHaveCount(0);
  await choose('Станция отправления', '123456 · Москва · МСК');
  await expect(confirmation).toContainText('При изменении параметров маршрута расчет сбросится');
  await confirmation.getByRole('button', { name: 'Отмена', exact: true }).click();
  await expect(picker).toBeVisible();
  await picker.getByRole('button', { name: 'Отмена', exact: true }).click();
  await expect(lookup('Станция отправления')).toContainText('Минск');
  await expect(lookup('Страна отправления')).toHaveText('Беларусь');
  await expect(form.getByRole('status')).toContainText(String(number));
  const wagons = form.getByLabel('Вагонов', { exact: true });
  await wagons.fill('2');
  await confirmation.getByRole('button', { name: 'Отмена', exact: true }).click();
  await expect(wagons).toHaveValue('1\u00a0234\u00a0567');
  await choose('Станция отправления', '123456 · Москва · МСК');
  await confirmation.getByRole('button', { name: 'Сбросить расчёт' }).click();
  await expect(picker).toHaveCount(0);
  await expect(lookup('Страна отправления')).toHaveText('Россия');
  await expect(form.getByRole('status')).toHaveCount(0);
  await expect(form.getByText('Базовый тариф')).toHaveCount(0);
  await calculate.click();
  const approvalStatus = form.locator('.request-approval-state');
  const approveDiscount = form.getByRole('button', { name: 'Согласовать скидку' });
  const recalculate = form.getByRole('button', { name: 'Пересчитать' });
  const recall = page.getByRole('dialog', { name: 'Расчёт на согласовании' });
  await expect(approvalStatus).toHaveText('Не согласована');
  await expect(approvalStatus).toHaveCSS('color', 'rgb(179, 38, 38)');
  await expect(approveDiscount).toBeDisabled();
  await discount.fill('4,0');
  await approveDiscount.click();
  await expect(approvalStatus).toHaveText('На согласовании');
  await expect(approvalStatus).toHaveCSS('color', 'rgb(57, 117, 28)');
  await expect(discount).not.toBeEditable();
  const calculationBeforeRecall = await form.getByRole('status').textContent();
  const tariffBeforeRecall = await amount('Базовый тариф');
  await recalculate.click();
  await recall.getByRole('button', { name: 'Отмена', exact: true }).click();
  await expect(approvalStatus).toHaveText('На согласовании');
  await expect(form.getByRole('status')).toHaveText(calculationBeforeRecall);
  expect(await amount('Базовый тариф')).toBe(tariffBeforeRecall);
  await recalculate.click();
  await recall.getByRole('button', { name: 'Отозвать и пересчитать' }).click();
  await expect(approvalStatus).toHaveText('Не согласована');
  await expect(approveDiscount).toBeEnabled();
  await discount.fill('10,0');
  await expect(approvalStatus).toHaveText('Не согласована');
  await calculationDate.fill(tomorrowText);
  await calculationDate.press('Enter');
  await confirmation.getByRole('button', { name: 'Сбросить расчёт' }).click();
  await expect(calculationDate).toHaveValue(tomorrowText);
  await expect(form.getByRole('status')).toHaveCount(0);
  tokenExpired = true;
  await page.clock.fastForward(6 * 60_000);
  await page.mouse.wheel(0, 250);
  expect(sessionRefreshes).toBe(0);
  await expect(form.getByLabel('Расчётный вес, т', { exact: true })).toHaveValue('1');
  await choose('Станция отправления', '123456 · Москва · МСК');
  expect(sessionRefreshes).toBe(1);
  await expect(calculationDate).toHaveValue(tomorrowText);
  await expect(form.getByLabel('Расчётный вес, т', { exact: true })).toHaveValue('1');
  await form.getByRole('button', { name: 'Отмена', exact: true }).click();
  allowed = false;
  await page.reload();
  await expect(page.locator('.tariff-card')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Доступ закрыт' })).toBeVisible();
  expect(errors).toEqual([]);
  console.log('PASS: navigation, cards, details, pages, search, eraser, sorting, period, unchanged filter, statistics, mobile, retry and access restriction.');
} finally { await browser.close(); }
