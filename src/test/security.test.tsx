import { expect, it } from 'vitest';
import { render } from '@testing-library/react';
import { LessonCard } from '../ui/components/LessonCard';
import { createLesson } from '../schedule/models';
import { AppDb } from '../storage/db';

it('renders subject, teacher, room and group as plain text', () => {
  const text = '<b>Химия</b>';
  const lesson = createLesson({
    startMs: 0, endMs: 3600000, subject: text, rowHash: 'test',
    teachers: [{ name: '<i>Преподаватель</i>' }], rooms: [{ name: '<u>305</u>' }],
  });
  const { container, rerender } = render(<LessonCard lesson={lesson} nowMs={0} />);
  expect(container.textContent).toContain(text);
  expect(container.textContent).toContain('<i>Преподаватель</i>');
  expect(container.textContent).toContain('<u>305</u>');
  expect(container.querySelector('b,i,u')).toBeNull();
  rerender(<LessonCard lesson={{ ...lesson, groupName: '<b>221</b>' }} nowMs={0} />);
  expect(container.textContent).toContain('<b>221</b>');
  expect(container.querySelector('b')).toBeNull();
});

it('retains the last nonempty group list and serializes replacements', async () => {
  const db = new AppDb();
  await db.replaceGroups(['0', '221', ' 0 ', '']);
  await db.replaceGroups([]);
  expect(await db.allGroups()).toEqual(['0', '221']);
  await Promise.all([db.replaceGroups(['A', 'B']), db.replaceGroups(['C', 'D'])]);
  expect(await db.allGroups()).toEqual(['C', 'D']);
});
