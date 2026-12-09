import { chromium, expect } from '@playwright/test';

const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
const context=await browser.newContext({ignoreHTTPSErrors:true,locale:'ru-RU'});
const page=await context.newPage();const errors=[];
page.on('pageerror',error=>errors.push(error.message));
try {
  await page.goto('https://localhost:8444/');
  await page.waitForURL('**/realms/asuvp/protocol/openid-connect/auth**',{timeout:60000});
  await page.locator('#username').fill(process.env.ASUVP_TEST_USER);
  await page.locator('#password').fill(process.env.ASUVP_TEST_PASSWORD);
  await page.locator('#kc-login').click();
  await expect(page.getByRole('button',{name:/Сообщения чата, непрочитанных/})).toBeVisible({timeout:60000});
  const response=await context.request.get('https://localhost:8444/bff/portal/chat');
  expect(response.status()).toBe(200);
  const messages=await response.json();expect(Array.isArray(messages)).toBe(true);expect(messages.length).toBeLessThanOrEqual(100);
  expect(new Set(messages.map(m=>m.id)).size).toBe(messages.length);
  for(let i=0;i<messages.length;i++){
    expect(typeof messages[i].text).toBe('string');expect(typeof messages[i].authorName).toBe('string');
    expect(Number.isFinite(Date.parse(messages[i].createdAt))).toBe(true);
    if(i)expect(messages[i].sequence).toBeGreaterThan(messages[i-1].sequence);
  }
  await page.getByRole('button',{name:/Сообщения чата, непрочитанных/}).click();
  if(messages.length)await expect(page.locator('.chat-message').first()).toBeVisible();
  else await expect(page.getByText('Начните общение',{exact:true})).toBeVisible();
  await expect.poll(async()=>{
    const state=await context.request.get('https://localhost:8444/bff/portal/snapshot');return (await state.json()).unreadChat;
  },{timeout:20000}).toBe(0);
  const rejected=await context.request.post('https://localhost:8444/bff/portal/chat/read',{data:{through:0}});
  expect(rejected.status()).toBe(400);
  const health=await context.request.get('https://localhost:8444/health/ready');expect(health.status()).toBe(200);
  expect((await health.json()).checks.Chat_DB).toBe('Healthy');expect(errors).toEqual([]);
  console.log(`PASS: Keycloak login, PostgreSQL chat (${messages.length} messages), UI, read marker and CSRF. No messages sent.`);
} finally {await browser.close();}
