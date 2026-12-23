import fs from 'node:fs';
import path from 'node:path';
import { cleanup, fireEvent, render, screen, within, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { appDb } from '../storage/db';
import { NhtkSchedulePwaApp } from '../ui/App';

const fixtures = {
  index: fs.readFileSync(
    path.resolve(__dirname, '../../public/snapshots/index.html'),
    'utf8',
  ),
  groups: fs.readFileSync(
    path.resolve(__dirname, '../../public/snapshots/gruppy.html'),
    'utf8',
  ),
  group18: fs.readFileSync(
    path.resolve(__dirname, '../../public/snapshots/group_18.12.131.html'),
    'utf8',
  ),
};

describe('Полный UI-поток PWA «Расписание НХТК»', () => {
  beforeEach(async () => {
    localStorage.clear();
    await appDb.wipeAll();

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        let decoded = url;
        for (let i = 0; i < 2; i++) {
          try {
            decoded = decodeURIComponent(decoded);
          } catch {
            break;
          }
        }

        if (decoded.includes('преподаватели.html')) {
          return new Response('<h1>Педагоги</h1><a href="teacher.html">Семёнова Е. А.</a>',
            { headers: { 'X-Schedule-Source': 'upstream-live' } });
        }
        if (decoded.includes('teacher.html')) {
          return new Response(`<table class="расписание">
            <tr class="заголовки"><td><div class="пара-заголовок"></div></td><td>Время</td><td>Группа</td><td>Предмет</td><td>Ауд.</td></tr>
            <tr class="занятие" data-время="[1797916800000,1797922500000]"><td>3</td><td>12:20</td><td>18.09.24</td><td>Химия</td><td>205</td></tr>
          </table>`, { headers: { 'X-Schedule-Source': 'upstream-live' } });
        }
        if (decoded.includes('группы.html') || decoded.includes('gruppy.html')) {
          return new Response(fixtures.groups, {
            status: 200,
            headers: { 'X-Schedule-Source': 'upstream-live' },
          });
        }
        if (decoded.includes('18.12.131')) {
          return new Response(fixtures.group18, {
            status: 200,
            headers: { 'X-Schedule-Source': 'upstream-live' },
          });
        }
        if (decoded.includes('/releases')) {
          return new Response(JSON.stringify({
            tag_name: 'v2.0.0+20',
            html_url: 'https://github.com/GeF00L1/ScheduleNHTK-Working/releases/tag/v2.0.0',
            body: '### Список изменений',
          }), { status: 200 });
        }
        return new Response(fixtures.index, {
          status: 200,
          headers: { 'X-Schedule-Source': 'upstream-live' },
        });
      }),
    );
  });

  afterEach(() => {
    cleanup();
  });

  it('НХТК AI открывает быстрые запросы, сохраняет и удаляет локальный диалог', async () => {
    await appDb.saveProfile({ groupCode: '18.12.131' });
    render(<NhtkSchedulePwaApp />);
    const nav = await screen.findByRole('navigation', { name: 'Нижняя навигация' });
    const entries = within(nav).getAllByRole('button');
    expect(entries[2]).toHaveAccessibleName('НХТК AI');
    fireEvent.click(entries[2]);
    fireEvent.click(await screen.findByLabelText('Быстрые запросы'));
    expect(screen.getByText('Где проходит английский?')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Что изменилось?'));
    expect(await screen.findByText('На устройстве')).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText('Повторить'));
    await screen.findByLabelText('Повторить');
    fireEvent.click(screen.getByText('Новый чат'));
    fireEvent.click(screen.getByLabelText('История'));
    fireEvent.click(screen.getByLabelText('Удалить чат'));
    expect(screen.getByText('Чем помочь?')).toBeInTheDocument();
    expect(localStorage.getItem('nhtk.ai.chats.v1')).not.toContain('Что изменилось?');
  });

  it('открывает педагога без выбора группы, показывает пары и возвращается к группам', async () => {
    render(<NhtkSchedulePwaApp />);
    fireEvent.click(await screen.findByText('Преподаватель'));
    fireEvent.change(await screen.findByLabelText('Поиск преподавателя'), { target: { value: '  СЕМЕНОВ  ' } });
    fireEvent.click(await screen.findByText('Семёнова Е. А.'));
    expect(await screen.findByText('Группа 18.09.24')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Неделя'));
    expect(screen.getByRole('button', { name: /Группа 18.09.24.*Химия/ })).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText('Сменить преподавателя'));
    await screen.findByLabelText('Поиск преподавателя');
    fireEvent.click(screen.getByLabelText('Назад'));
    expect(await screen.findByText('Кто ты?')).toBeInTheDocument();
  });

  it('показывает новый релиз в настройках, не перекрывая расписание', async () => {
    await appDb.saveProfile({ groupCode: '18.12.131' });
    render(<NhtkSchedulePwaApp />);
    await screen.findByTitle('Доступно обновление');
    expect(screen.queryByText(/Новая версия мобильного приложения/)).toBeNull();
    fireEvent.click(screen.getAllByText('Настройки')[0]);
    expect(await screen.findByText(/Новая версия мобильного приложения 2.0.0/)).toBeInTheDocument();
    expect(screen.getByText('Что нового').closest('details')).not.toHaveAttribute('open');
  });

  it('проходит путь: выбор группы → Главная → Расписание → Как установить (Android/iPhone/ПК) → Настройки (смена темы)', async () => {
    const { unmount } = render(<NhtkSchedulePwaApp />);

    // 1. Экран выбора группы при первом запуске
    fireEvent.click(await screen.findByText('Студент'));
    await waitFor(() => {
      expect(screen.getByText('Выбери группу')).toBeInTheDocument();
    });
    const searchInput = await screen.findByPlaceholderText('Поиск по номеру группы');
    fireEvent.change(searchInput, { target: { value: '18.12.131' } });

    const groupTile = await screen.findByText('18.12.131');
    fireEvent.click(groupTile);
    expect(groupTile).toHaveAttribute('aria-pressed','true');
    fireEvent.click(screen.getByText('Продолжить'));

    expect((await screen.findAllByText('Главная'))[0]).toBeInTheDocument();
    // 2. Главный экран: есть шапка с кнопкой синхронизации и карточка группы, нет лишних карточек
    await waitFor(() => {
      expect(screen.getByLabelText('Группа 18.12.131')).toBeInTheDocument();
    });
    const header = screen.getByLabelText('Синхронизировать расписание').closest('header');
    expect(header?.nextElementSibling).toBe(screen.getByLabelText('Группа 18.12.131'));
    expect(screen.queryByText('Проверить обновления')).not.toBeInTheDocument();

    // 3. Переход в раздел «Расписание» и переключение День / Неделя
    fireEvent.click(screen.getAllByText('Расписание')[0]);
    await waitFor(() => {
      expect(screen.getByRole('tab', { name: 'Неделя' })).toBeInTheDocument();
    });
    const strip = screen.getByRole("group", { name: "Дни недели" });
    const days = within(strip).getAllByRole("button");
    expect(days).toHaveLength(7);
    const otherDay = days.find(day => day.getAttribute("aria-pressed") === "false")!;
    fireEvent.click(otherDay);
    expect(otherDay).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole('tab', { name: 'Неделя' }));
    expect(strip).not.toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Неделя' })).toHaveAttribute(
      'aria-selected',
      'true',
    );

    // 4. Переход в раздел «Как установить приложение» и проверка всех трёх платформ
    fireEvent.click(screen.getByLabelText('Изменения'));
    expect(screen.getByText('История изменений')).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText('Назад'));
    fireEvent.click(screen.getAllByText('Настройки')[0]);
    fireEvent.click(screen.getByText('Как установить приложение'));
    await waitFor(() => {
      expect(screen.getByText('Как установить приложение')).toBeInTheDocument();
    });

    // Android — все 5 обязательных шагов
    fireEvent.click(screen.getByRole('tab', { name: 'Android' }));
    expect(
      screen.getAllByText('Откройте сайт в Google Chrome').length,
    ).toBeGreaterThan(0);
    expect(
      screen.getByText('Нажмите на меню браузера (три точки)'),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        'Выберите «Установить приложение» или «Добавить на главный экран»',
      ),
    ).toBeInTheDocument();
    expect(screen.getByText('Подтвердите установку')).toBeInTheDocument();
    expect(
      screen.getByText('Найдите иконку приложения на рабочем столе'),
    ).toBeInTheDocument();

    // iPhone — все 4 обязательных шага
    fireEvent.click(screen.getByRole('tab', { name: 'iPhone' }));
    expect(screen.getAllByText('Откройте сайт в Safari').length).toBeGreaterThan(0);
    expect(screen.getByText('Нажмите кнопку «Поделиться»')).toBeInTheDocument();
    expect(screen.getByText('Выберите «На экран Домой»')).toBeInTheDocument();
    expect(screen.getByText('Подтвердите добавление')).toBeInTheDocument();

    // Компьютер — все 4 обязательных шага
    fireEvent.click(screen.getByRole('tab', { name: 'Компьютер' }));
    expect(
      screen.getAllByText('Откройте сайт в поддерживаемом браузере').length,
    ).toBeGreaterThan(0);
    expect(
      screen.getByText(
        'Найдите кнопку установки в адресной строке или меню браузера',
      ),
    ).toBeInTheDocument();
    expect(screen.getByText('Нажмите «Установить»')).toBeInTheDocument();
    expect(
      screen.getByText('Запустите приложение отдельно от вкладки браузера'),
    ).toBeInTheDocument();

    // 5. Переход в «Настройки», смена темы на Светлую и проверка сохранения
    fireEvent.click(screen.getAllByText('Настройки')[0]);
    await waitFor(() => {
      expect(screen.getByText('Тема интерфейса')).toBeInTheDocument();
    });
    const channel = screen.getByRole('link', { name: /Telegram-канал.*@schedulenhtk/ });
    expect(channel).toHaveAttribute('href', 'https://t.me/schedulenhtk');
    expect(channel).toHaveAttribute('target', '_blank');
    const themeTrigger = screen.getByLabelText('Тема интерфейса');
    fireEvent.click(themeTrigger);
    fireEvent.click(screen.getByRole('option', { name: 'Светлая' }));

    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
    expect(localStorage.getItem('linearThemeOption')).toBe('light');

    unmount();
  });

  it('сохраняет выбранную группу и расписание после перезагрузки страницы и при офлайн-режиме', async () => {
    await appDb.saveProfile({ groupCode: '18.12.131' });
    Object.defineProperty(navigator, 'onLine', { value: false, configurable: true });

    const { unmount } = render(<NhtkSchedulePwaApp />);

    await waitFor(() => {
      expect(screen.getAllByText('18.12.131')[0]).toBeInTheDocument();
    });
    expect(
      screen.getByText('Офлайн-режим · показано сохранённое расписание'),
    ).toBeInTheDocument();

    Object.defineProperty(navigator, 'onLine', { value: true, configurable: true });
    unmount();
  });
});
