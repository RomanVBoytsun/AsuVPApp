import { chromium, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
const root = path.resolve('../AsuVPApp.Server/wwwroot');
const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
const page = await browser.newPage({ viewport: { width: 1200, height: 1000 }, locale: 'ru-RU' });
const rows = Array.from({ length: 23 }, (_, i) => ({
  id: 'id-' + i, number: 'Д-' + (i + 1), date: `2026-10-${String(i + 1).padStart(2, '0')}T00:00:00`,
  name: 'Договор организации перевозок № Д-' + (i + 1), customer: 'ООО «Заказчик ' + (i + 1) + '»',
  customerInn: '1234567890', customerOkpo: '12345678', performer: 'ООО «Русагротранс»',
  customerId:'11111111-1111-1111-1111-111111111111',performerId:'22222222-2222-2222-2222-222222222222',
  performerInn: '9876543210', performerOkpo: '87654321', isActive: i % 2 === 0,
  template: 'Договор транспортно-экспедиционного обслуживания', type: 'client',
  dateBeg: '2026-01-' + String(i % 3 + 1).padStart(2, '0') + 'T00:00:00', dateEnd: i === 22 ? null : '2026-12-31T00:00:00', dateStop: null,
}));
const agreementResponse = ({ number, date, name, customer, performer, ...rest }) => ({ ...rest,
  agreementNumber: number, agreementDate: date, agreementName: name, customerName: customer, performerName: performer });
page.on('pageerror', error => console.log('PAGE ERROR:',error.message));
let fail = false;
let missingFinance = false;
let contractRequests = 0;
try {
  await page.route('https://localhost:8444/**', async route => {
    const url = new URL(route.request().url());
    if (url.pathname === '/auth/session') return route.fulfill({ json: { authenticated: true, userId: 'fixture', name: 'Проверка', username: 'fixture', roles: [], csrfToken: 'fixture' } });
    if (url.pathname === '/bff/access/me') return route.fulfill({ json: { isAdministrator: false, permissions: { 'contracts.client': { view: true }, 'contracts.partner': { view: true } } } });
    if (url.pathname === '/bff/health') return route.fulfill({ json: { status: 'Healthy', checks: {} } });
    if (url.pathname === '/bff/portal/snapshot') return route.fulfill({ json: { notices: [], unreadChat: 0, unreadNotifications: 0, feedbackEmail: '' } });
    if (url.pathname === '/bff/agreements') { contractRequests++; return fail ? route.fulfill({ status: 503 }) : route.fulfill({ headers: { 'Server-Timing': 'db;dur=12.50' }, json: (url.searchParams.get('type') === 'partner' ? [{ ...rows[0], type: 'partner' }] : rows).map(agreementResponse) }); }
    if(url.pathname==='/bff/agreements/operational-balances')return route.fulfill({json:url.searchParams.get('ids').split(',').map(id=>missingFinance?{agreementId:id}:{agreementId:id,asOf:'2026-11-17',balance:id==='id-21'?100000:-76543.21,debtSince:id==='id-21'?null:'2026-10-15',accrued:450000,paid:400000})});
    if (url.pathname.startsWith('/bff/')) return route.fulfill({ json: [] });
    const file = url.pathname.startsWith('/assets/') ? path.join(root, url.pathname) : path.join(root, 'index.html');
    return route.fulfill({ body: await readFile(file), contentType: file.endsWith('.js') ? 'text/javascript' : file.endsWith('.css') ? 'text/css' : 'text/html' });
  });
  await page.goto('https://localhost:8444/settlements/contracts');
  const addMessage = page.waitForEvent('dialog');
  const addClick = page.getByRole('button',{name:'Добавить',exact:true}).click();
  const addPopup = await addMessage;
  expect(addPopup.message()).toBe('Будет сделано позже');
  await addPopup.accept(); await addClick;
  await expect(page.locator('.contract-card')).toHaveCount(12);
  await page.getByRole('button', { name: /Фильтр/ }).click();

  const initialDialog = page.getByRole('dialog', { name: 'Фильтр договоров' });
  await expect(initialDialog.getByRole('combobox', {name:'Статус',exact:true})).toHaveValue('active');
  await expect(initialDialog.getByRole('combobox', {name:'Статус',exact:true}).locator('..')).toHaveClass(/\bcf-selected\b/);
  const beforeUnchanged = contractRequests;
  await initialDialog.getByRole('button', {name:/Применить/}).click();
  await expect(initialDialog).toHaveCount(0);
  expect(contractRequests).toBe(beforeUnchanged);
  await expect(page.locator('.contract-card')).toHaveCount(12);
  await page.getByRole('button', {name:/Фильтр/}).click();
  await initialDialog.getByRole('button', {name:'Сбросить всё'}).click();
  await expect(initialDialog.getByRole('combobox', {name:'Статус',exact:true}).locator('..')).not.toHaveClass(/\bcf-selected\b/);
  await initialDialog.getByRole('button', {name:/Применить/}).click();
  await expect(page.locator('.contract-card')).toHaveCount(20);
  expect(contractRequests).toBe(beforeUnchanged + 1);
  const statisticsButton = page.getByRole('button', {name:'Статистика запроса',exact:true});
  await statisticsButton.hover();
  const statisticsPanel = page.getByRole('region', {name:'Статистика последнего запроса'});
  await expect(statisticsPanel).toContainText('23');
  await expect(statisticsPanel).toContainText('0,013 с');
  await expect(statisticsPanel.locator('dd').last()).toContainText(' с');
  await statisticsButton.click();
  await page.getByLabel('Поиск договоров').hover();
  await expect(statisticsPanel).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(statisticsPanel).toHaveCount(0);
  await page.getByLabel('Сортировка договоров').focus();
  const sortHit = await page.locator('.contracts-sort').evaluate(el => {
    const r = el.getBoundingClientRect();
    return { arrowTarget: document.elementFromPoint(r.right - 10, r.top + r.height / 2)?.tagName,
      outline: getComputedStyle(el).outlineStyle, innerOutline: getComputedStyle(el.querySelector('select')).outlineStyle };
  });
  expect(sortHit.arrowTarget).toBe('SELECT');
  expect(sortHit.outline).toBe('solid');
  expect(sortHit.innerOutline).toBe('none');
  await expect(page.locator('.contract-card')).toHaveCount(20);
  await expect(page.locator('.contract-card').first()).toContainText('Д-23');
  await page.getByRole('button', { name: 'Фильтр', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Фильтр договоров' });
  await expect(dialog).toBeVisible();
  await dialog.getByLabel('Номер договора', { exact: true }).fill('Д-23');
  await dialog.getByRole('button', { name: 'Отмена', exact: true }).click();

  await expect(page.locator('.contract-card')).toHaveCount(20);
  await page.getByRole('button', { name: 'Фильтр', exact: true }).click();
  await expect(dialog.getByLabel('Номер договора', { exact: true })).toHaveValue('');
  await dialog.getByLabel('Дата договора с', { exact: true }).fill('2026-12-31');
  await dialog.getByLabel('Дата договора по', { exact: true }).fill('2026-01-01');
  await dialog.getByRole('button', { name: /Применить/ }).click();
  await expect(dialog.getByRole('alert')).toBeVisible();
  await dialog.getByRole('button', { name: 'Сбросить всё' }).click();
  await dialog.getByText('Дополнительные условия', { exact: true }).click();
  await dialog.getByLabel('Без даты окончания').check();
  await dialog.getByRole('button', { name: /Применить/ }).click();
  await expect(page.locator('.contract-card')).toHaveCount(1);
  await expect(page.locator('.contract-card').first()).toContainText('Д-23');
  await page.getByRole('button', { name: 'Сбросить фильтр', exact: true }).click();

  await expect(page.locator('.contract-card')).toHaveCount(20);
  await page.setViewportSize({width:390,height:844});
  await page.getByRole('button', { name: 'Фильтр', exact: true }).click();
  if(await dialog.evaluate(el=>el.scrollWidth>el.clientWidth)) throw Error('Filter mobile overflow');
  await page.screenshot({path:'../../artifacts/contracts-filter-mobile.png'});
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await page.setViewportSize({width:1200,height:1000});
  const contractName = page.getByRole('button', { name: 'Договор организации перевозок № Д-23', exact: true });
  const beforeViewRequests = contractRequests;
  await contractName.click();
  const view = page.getByRole('dialog', { name: 'Просмотр договора' });
  await expect(view).toBeVisible();
  await expect(view).toContainText('Договор организации перевозок № Д-23');
  await expect(view.getByRole('region', { name: 'Заказчик', exact: true })).toContainText('1234567890');
  await page.context().route('**/settlements/counterparties?counterpartyId=*',route=>route.fulfill({contentType:'text/html',body:'<title>Counterparty navigation fixture</title>'}));
  for(const [name,id] of [['Заказчик','11111111-1111-1111-1111-111111111111'],['Исполнитель','22222222-2222-2222-2222-222222222222']]){
    const link=view.getByRole('region',{name,exact:true}).getByRole('link');
    await expect(link).toHaveAttribute('href','/settlements/counterparties?counterpartyId='+id);
    await expect(link).toHaveAttribute('target','_blank');
    const [popup]=await Promise.all([page.waitForEvent('popup'),link.click()]);
    await expect(popup).toHaveURL('https://localhost:8444/settlements/counterparties?counterpartyId='+id);
    expect(await popup.evaluate(()=>window.opener)).toBeNull();
    await popup.close();
    await expect(view).toBeVisible();
  }
  await expect(view.getByRole('region', { name: 'Исполнитель', exact: true })).toContainText('9876543210');
  await expect(view).toContainText('Бессрочно');
  await expect(view).toContainText(/-76\s*543,21/);
  await page.screenshot({path:'../../artifacts/contract-view-desktop.png'});
  await page.keyboard.press('Escape');
  await expect(view).toHaveCount(0);
  await expect(contractName).toBeFocused();
  expect(contractRequests).toBe(beforeViewRequests);
  await expect(page.getByRole('button', { name: 'Подробнее о договоре Д-23', exact: true })).toHaveAttribute('aria-expanded','false');
  await page.setViewportSize({width:390,height:844});
  await contractName.click();
  await expect(view).toBeVisible();
  if(await view.evaluate(el=>el.scrollWidth>el.clientWidth))throw Error('Contract view mobile overflow');
  await page.screenshot({path:'../../artifacts/contract-view-mobile.png'});
  await view.getByRole('button',{name:'Закрыть',exact:true}).click();
  await page.setViewportSize({width:1200,height:1000});
  await page.getByRole('button', { name: 'Подробнее о договоре Д-23', exact: true }).click();
  await expect(page.locator('.contract-details')).toContainText('1234567890');
  await expect(page.locator('.contract-card').first()).toContainText('Бессрочно');
  const firstCard = page.locator('.contract-card').first();
  await expect(firstCard.locator('.contract-balance')).toContainText(/-76\s*543,21/);
  await firstCard.locator('.contract-balance').hover();
  await expect(firstCard.getByRole('tooltip')).toBeVisible();
  await expect(firstCard.locator('.contract-balance')).toHaveClass(/negative/);
  await expect(firstCard.locator('.contract-debt')).toContainText('с 15.10.2026');
  const negativeCard = page.locator('.contract-card').filter({has: page.getByRole('heading',{name:'Договор организации перевозок № Д-21',exact:true})});
  await expect(negativeCard.locator('.contract-balance')).toHaveClass(/negative/);
  await expect(negativeCard.locator('.contract-balance')).toContainText(/-76\s*543,21/);
  await expect(negativeCard.locator('.contract-debt-value')).toHaveClass(/negative/);
  await expect(negativeCard.locator('.contract-debt-value')).toContainText('с 15.10.2026');
  const zeroCard = page.locator('.contract-card').filter({has: page.getByRole('heading',{name:'Договор организации перевозок № Д-22',exact:true})});
  await expect(zeroCard.locator('.contract-balance')).toContainText(/\+100\s*000,00/);
  await expect(zeroCard.locator('.contract-debt')).toContainText('Отсутствует');
  await expect(zeroCard.locator('.contract-balance')).toHaveClass(/positive/);
  await expect(firstCard.locator('.contract-movement')).toContainText(/450\s*000,00/);
  await expect(firstCard.locator('.contract-movement')).toContainText(/400\s*000,00/);
  for (const name of ['Редактировать', 'Действие', 'Создать копию', 'Удалить', 'Печать договора']) {
    const message = page.waitForEvent('dialog');
    const click = firstCard.getByRole('button', { name, exact: true }).click();
    const popup = await message;
    expect(popup.message()).toBe('Будет сделано позже');
    await popup.accept(); await click;
  }
  await firstCard.getByRole('button',{name:'Открыть договор',exact:true}).click();
  await expect(view).toBeVisible();
  await view.getByRole('button',{name:'Закрыть карточку договора',exact:true}).click();
  await firstCard.screenshot({ path: '../../artifacts/contract-expanded.png' });
  await firstCard.getByRole('button', { name: 'Свернуть Д-23', exact: true }).click();
  await firstCard.screenshot({ path: '../../artifacts/contract-collapsed.png' });
  await page.screenshot({ path: '../../artifacts/contracts-cards-desktop.png', fullPage: true });
  await page.getByRole('button', { name: 'Следующая страница' }).click();
  await expect(page.locator('.contract-card')).toHaveCount(3);
  await page.getByLabel('Сортировка договоров').selectOption('number');

  await expect(page.locator('.contract-card')).toHaveCount(20);
  await expect(page.locator('.contract-card').first()).toContainText('№ Д-1');
  await page.getByRole('button', { name: 'Фильтр', exact: true }).click();
  await page.getByRole('dialog', { name: 'Фильтр договоров' }).getByRole('combobox', { name: 'Статус', exact: true }).selectOption('active');
  await page.getByRole('dialog', { name: 'Фильтр договоров' }).getByRole('button', { name: /Применить/ }).click();
  await expect(page.locator('.contract-card')).toHaveCount(12);
  await page.getByLabel('Поиск договоров').fill('ничего-нет');
  await expect(page.getByRole('heading', { name: 'Договоры не найдены' })).toBeVisible();
  await page.getByRole('button', {name:'Очистить поиск',exact:true}).click();
  await expect(page.getByLabel('Поиск договоров')).toHaveValue('');
  await expect(page.getByLabel('Поиск договоров')).toBeFocused();
  await expect(page.getByRole('button', {name:'Очистить поиск',exact:true})).toHaveCount(0);
  await expect(page.locator('.contract-card')).toHaveCount(12);
  await page.getByLabel('Поиск договоров').fill('9876543210');
  await expect(page.locator('.contract-card')).toHaveCount(12);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator('.contract-card').first()).toBeVisible();
  if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)) throw Error('Mobile horizontal overflow');
  await page.screenshot({ path: '../../artifacts/contracts-cards-mobile.png', fullPage: true });
  await page.getByRole('navigation', { name: 'Типы договоров' }).getByRole('link', { name: 'С экспедиторами' }).click();
  await expect(page.locator('.contract-card')).toHaveCount(1);
  await page.getByRole('button', { name: 'Подробнее о договоре Д-1', exact: true }).click();
  await expect(page.locator('.contract-details')).toContainText('С экспедиторами');
  fail = true;
  await page.getByRole('button', { name: 'Обновить', exact: true }).click();
  await expect(page.locator('.contracts-cards-view [role="alert"]')).toBeVisible();
  fail = false;
  await page.getByRole('button', { name: 'Повторить', exact: true }).click();
  await expect(page.locator('.contract-card')).toHaveCount(1);
  missingFinance=true;
  await Promise.all([page.waitForResponse(response=>response.url().includes('/bff/agreements/operational-balances')),page.getByRole('button',{name:'Обновить',exact:true}).click()]);
  await expect(page.locator('.contract-balance')).toContainText('+0,00 ₽');
  await expect(page.locator('.contract-balance')).toHaveClass(/positive/);
  await expect(page.locator('.contract-debt-value')).toContainText('Отсутствует');
  console.log('Contracts cards OK: details, dates, search, sorting, status, pagination, type tabs, error/retry, mobile, absent financial values.');
} finally { await browser.close(); }
