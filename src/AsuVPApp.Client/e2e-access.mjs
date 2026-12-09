// Browser component test with an explicit API fixture. Server authorization is
// separately exercised by AccessControlTests; no real user's password is used.
import { chromium, expect as baseExpect } from '@playwright/test';
const expect = baseExpect.configure({timeout:30000});
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
const context=await browser.newContext({ignoreHTTPSErrors:true,viewport:{width:1440,height:1050},locale:'ru-RU'});
const page=await context.newPage();
const keys=['counterparties','contracts.client','contracts.partner'];
const empty=()=>Object.fromEntries(keys.map(key=>[key,{view:false,edit:false,delete:false}]));
const users=[{user:{id:'u1',name:'Пользователь 1',username:'user1'},version:0,permissions:empty()},{user:{id:'u2',name:'Пользователь 2',username:'user2'},version:0,permissions:empty()}];
let administrator=true;
try{
 await page.route('**/auth/session',r=>r.fulfill({json:{authenticated:true,userId:'owner',name:'Роман Бойцун',username:'romanvboytsun',roles:[],csrfToken:'test-csrf'}}));
 await page.route('**/bff/portal/snapshot',r=>r.fulfill({json:{notices:[],unreadChat:0,unreadNotifications:0,feedbackEmail:''}}));
 await page.route('**/bff/health',r=>r.fulfill({json:{status:'Healthy',checks:{Postgres_DB:'Healthy',Keycloak_Availability:'Healthy'}}}));
 await page.route('**/bff/agreements?*',r=>r.fulfill({json:[]}));
 await page.route('**/bff/access/me',r=>r.fulfill({json:{isAdministrator:administrator,permissions:administrator?Object.fromEntries(keys.map(k=>[k,{view:true,edit:false,delete:false}])):users[0].permissions}}));
 await page.route('**/bff/admin/access/**',async r=>{
  if(!administrator)return r.fulfill({status:403,json:{}});
  if(r.request().method()==='GET')return r.fulfill({json:{users,resources:[{id:'counterparties',name:'Контрагенты',group:'Взаиморасчеты'},{id:'contracts.client',name:'Договоры с клиентами',group:'Договоры'},{id:'contracts.partner',name:'Договоры с соисполнителями',group:'Договоры'}],storage:'memory'}});
  const id=r.request().url().split('/').at(-1), body=r.request().postDataJSON(), user=users.find(u=>u.user.id===id);
  expect(r.request().headers()['x-csrf-token']).toBe('test-csrf');
  expect(body.version).toBe(user.version);
  user.version++;user.permissions=body.permissions;
  return r.fulfill({json:user});
 });
 await page.goto('https://localhost:8444/');
 await page.getByRole('navigation',{name:'Основная навигация'}).getByRole('button',{name:'Администрирование',exact:true}).hover();
 await page.locator('.grouped-mega').getByRole('link',{name:'Настройка прав',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Права пользователей',exact:true})).toBeVisible();
 await expect(page.locator('.access-user-list button')).toHaveCount(2);
 await page.getByRole('checkbox',{name:'Договоры с соисполнителями: Удаление',exact:true}).check();
 await expect(page.getByRole('checkbox',{name:'Договоры с соисполнителями: Просмотр',exact:true})).toBeChecked();
 await expect(page.getByRole('checkbox',{name:'Договоры с соисполнителями: Просмотр',exact:true})).toBeDisabled();
 await expect(page.getByRole('checkbox',{name:'Договоры с соисполнителями: Редактирование',exact:true})).not.toBeChecked();
 await page.getByRole('button',{name:'Сохранить права',exact:true}).click();
 await expect(page.getByRole('status')).toContainText('Права сохранены в памяти');
 await page.locator('.access-user-list').getByRole('button',{name:/Пользователь 2/}).click();
 await page.getByRole('checkbox',{name:'Договоры с клиентами: Редактирование',exact:true}).check();
 await expect(page.getByRole('checkbox',{name:'Договоры с клиентами: Просмотр',exact:true})).toBeChecked();
 await expect(page.getByRole('checkbox',{name:'Договоры с клиентами: Удаление',exact:true})).not.toBeChecked();
 await page.getByRole('button',{name:'Сохранить права',exact:true}).click();
 await expect(page.getByRole('status')).toBeVisible();
 await page.screenshot({path:'../../artifacts/access-settings.png',fullPage:true});
 await page.setViewportSize({width:390,height:844});
 if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth))throw Error('Access page mobile overflow');
 await page.screenshot({path:'../../artifacts/access-settings-mobile.png',fullPage:true});
 administrator=false;
 await page.reload();
 await expect(page.getByRole('heading',{name:'Доступ закрыт',exact:true})).toBeVisible();
 await expect(page.getByRole('button',{name:'Администрирование',exact:true})).toHaveCount(0);
 await page.goto('https://localhost:8444/settlements/contracts');
 await expect(page.getByRole('navigation',{name:'Типы договоров'}).getByRole('link')).toHaveText(['С экспедиторами']);
 await page.goto('https://localhost:8444/settlements/contracts?type=client');
 await expect(page.getByRole('heading',{name:'Нет доступа к этому типу договоров',exact:true})).toBeVisible();
 console.log('Access UI OK: two users, independent edit/delete, derived view, save, restricted admin menu, contract types, mobile.');
}catch(error){await page.screenshot({path:'../../artifacts/access-failure.png',fullPage:true});throw error}
finally{await browser.close()}
