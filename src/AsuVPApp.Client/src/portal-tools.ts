export type Section = { path: string; title: string; description: string };
export function searchSections(sections: Section[], query: string) {
  const normalize = (value: string) => value.toLocaleLowerCase('ru').replaceAll('ё', 'е').trim();
  const terms = normalize(query).split(/\s+/).filter(Boolean);
  return sections.filter(section => terms.every(term => normalize(section.title + ' ' + section.description).includes(term)));
}
export function feedbackMailto(email: string, subject: string, text: string) {
  const recipient = encodeURIComponent(email.trim()).replace(/%40/gi, '@');
  return `mailto:${recipient}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(text)}`;
}
export const sectionHelp: Record<string, { title: string; text: string; steps: string[] }> = {
  '/': { title: 'Обзор системы', text: 'Сводка строится по последним 10 записям API. Это текущая выборка, а не статистика за всё время.', steps: ['Нажмите «Обновить», чтобы запросить свежие данные.', 'Выберите прибор над графиком для просмотра его показаний.', 'Для чтения нужна роль asu_telemetry_reader.'] },
  '/telemetry': { title: 'Журнал показаний', text: 'Журнал показывает последние 10 записей в порядке получения сервером.', steps: ['Введите идентификатор прибора в поле поиска.', 'CSV выгружает текущую полученную выборку.', 'Время отображается в часовом поясе вашего устройства.'] },
  '/telemetry/new': { title: 'Передача показания', text: 'Форма сохраняет измерение через API. Требуется роль asu_telemetry_writer.', steps: ['Укажите прибор, значение и время измерения.', 'При ошибке повторите отправку: UUID сохранится, дубликат не создастся.', 'После подтверждения сервером следующее измерение получит новый UUID.'] },
  '/meters': { title: 'Приборы учёта', text: 'Здесь перечислены приборы из последних полученных записей, а не полный реестр оборудования.', steps: ['Обновите данные, чтобы увидеть новые приборы.', 'Карточка содержит последнее полученное показание прибора.'] },
  '/analytics': { title: 'Аналитика', text: 'График отображает измерения одного прибора по времени снятия показания.', steps: ['Выберите прибор в выпадающем списке.', 'Для линии нужны минимум два показания одного прибора.', 'Единицы измерения API не передаёт.'] },
  '/system': { title: 'Состояние сервисов', text: 'Проверка готовности API показывает доступность PostgreSQL и Keycloak.', steps: ['«Доступна» означает успешную проверку зависимости.', 'При ошибке обновите страницу; если проблема сохраняется, сообщите администратору.'] },
  '/access': { title: 'Мой доступ', text: 'Профиль показывает пользователя Keycloak и его роли.', steps: ['asu_telemetry_reader разрешает чтение; asu_telemetry_writer — запись.', 'Права изменяет администратор Keycloak.', '«Сменить пароль» открывает штатную защищённую форму Keycloak.'] },
};
