import { describe, expect, it } from 'vitest';
import { feedbackMailto, searchSections } from './portal-tools';
const sections = [{ path: '/meters', title: 'Приборы учёта', description: 'Просмотр измерений' }, { path: '/access', title: 'Мой доступ', description: 'Профиль и роли' }];
describe('section search', () => {
  it('ignores case, ё and whitespace and matches all words', () => { expect(searchSections(sections, '  УЧЕТА приборы  ')).toEqual([sections[0]]); });
  it('searches descriptions and handles no matches', () => { expect(searchSections(sections, 'профиль')).toEqual([sections[1]]); expect(searchSections(sections, 'несуществующий')).toEqual([]); });
});
it('encodes mailto text without allowing query injection', () => {
  const result = feedbackMailto('support@example.ru', 'Вопрос & тест?', 'Строка 1\nСтрока 2 & cc=bad');
  expect(result).toContain('mailto:support@example.ru?subject=');
  const url = new URL(result);
  expect(url.searchParams.get('subject')).toBe('Вопрос & тест?');
  expect(url.searchParams.get('body')).toBe('Строка 1\nСтрока 2 & cc=bad');
  expect(url.searchParams.has('cc')).toBe(false);
});
