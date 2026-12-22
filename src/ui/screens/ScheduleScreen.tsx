/**
 * Экран расписания (`ScheduleScreen`) — точный перенос `lib/ui/screens/schedule_screen.dart`:
 *  - компактный переключатель «День / Неделя» (переходит в iconOnly на узких экранах < 330px);
 *  - быстрый возврат «К текущему дню» и переключение дат (включая стрелки ← / → на клавиатуре ПК);
 *  - просмотр по дням, 7-дневный недельный вид и подгрузка архивных недель колледжа.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Archive,
  CalendarCheck,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  CloudDownload,
  LayoutList,
  History,
} from 'lucide-react';
import { AppError } from '../../core/errors';
import { dayMonthRu, fullDateRu } from '../../core/ruDates';
import {
  collegeMidnightMsOfDayKey,
  collegeTime,
  dayKeyOf,
  dayKeyPlus,
  weekStartKeyOf,
} from '../../core/tz';
import type { Lesson } from '../../schedule/models';
import { useApp, useDayLessons, useRangeLessons } from '../../state/AppContext';
import { DayLessonList } from '../components/LessonCard';
import { LessonDetailsDialog } from '../components/LessonDetailsDialog';
import {
  LinearBadge,
  LinearSegmentedControl,
  LinearSurface,
} from '../components/LinearUi';
import { useStaggerList } from '../motion';

export function ScheduleScreen() {
  const { group, nowMs, syncService, openChangesModal, openGroupPickerModal, online } = useApp();

  const todayKey = dayKeyOf(nowMs);
  const thisWeekKey = weekStartKeyOf(nowMs);

  const [mode, setMode] = useState<'day' | 'week'>('day');
  const [selectedDayKey, setSelectedDayKey] = useState<string>(() => todayKey);
  const [selectedWeekKey, setSelectedWeekKey] = useState<string>(() => thisWeekKey);
  const [selectedLesson, setSelectedLesson] = useState<Lesson | null>(null);
  const [iconOnlySegments, setIconOnlySegments] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 430 : false,
  );

  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onResize = () => setIconOnlySegments(window.innerWidth < 430);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const shift = useCallback(
    (days: number) => {
      if (mode === 'week') {
        setSelectedWeekKey((curr) => {
          const next = dayKeyPlus(curr, days);
          setSelectedDayKey(next);
          return next;
        });
      } else {
        setSelectedDayKey((curr) => {
          const next = dayKeyPlus(curr, days);
          setSelectedWeekKey(weekStartKeyOf(collegeMidnightMsOfDayKey(next)));
          return next;
        });
      }
    },
    [mode],
  );

  // Навигация клавишами ← / → на компьютере
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.key === 'ArrowLeft') shift(mode === 'week' ? -7 : -1);
      if (e.key === 'ArrowRight') shift(mode === 'week' ? 7 : 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mode, shift]);

  const day = collegeTime(collegeMidnightMsOfDayKey(selectedDayKey));
  const dayLabel = `${fullDateRu(day.weekday, day.day, day.month)} ${day.year}`;

  const monday = collegeTime(collegeMidnightMsOfDayKey(selectedWeekKey));
  const sunday = collegeTime(
    collegeMidnightMsOfDayKey(dayKeyPlus(selectedWeekKey, 6)),
  );
  const weekLabel = `${dayMonthRu(monday.day, monday.month)} — ${dayMonthRu(sunday.day, sunday.month)} ${sunday.year}`;

  const isViewingCurrent =
    mode === 'week' ? selectedWeekKey === thisWeekKey : selectedDayKey === todayKey;

  useStaggerList(scrollRef, `${mode}-${selectedDayKey}-${selectedWeekKey}`);

  return (
    <>
      <header className="linear-appbar">
        <div className="linear-appbar-inner">
          <h1 className="appbar-title">Расписание</h1>

          {!isViewingCurrent && (
            <button
              type="button"
              className="icon-btn"
              title="К текущему дню"
              aria-label="К текущему дню"
              onClick={() => {
                setSelectedDayKey(dayKeyOf(nowMs));
                setSelectedWeekKey(weekStartKeyOf(nowMs));
              }}
            >
              <CalendarCheck size={15.5} />
            </button>
          )}

          <LinearSegmentedControl<'day' | 'week'>
            ariaLabel="Режим просмотра расписания"
            iconOnly={iconOnlySegments}
            selected={mode}
            onChange={setMode}
            segments={[
              {
                value: 'day',
                label: 'День',
                icon: <LayoutList size={13.5} />,
                tooltip: 'День',
              },
              {
                value: 'week',
                label: 'Неделя',
                icon: <CalendarDays size={13.5} />,
                tooltip: 'Неделя',
              },
            ]}
          />
        </div>
      </header>

      <div className="responsive-body">
        <LinearSurface margin="10px var(--margin-h) 0" padding="12px 16px">
          <div className="group-summary">
            <div>
              <small>МОЯ ГРУППА</small>
              <strong>{group}</strong>
            </div>
            <button className="icon-btn" aria-label="Изменения" onClick={openChangesModal}><History size={20} /></button>
            <button className="btn-text" onClick={openGroupPickerModal}>Сменить</button>
          </div>
          {!online && <small>Офлайн-режим · показано сохранённое расписание</small>}
        </LinearSurface>
      </div>

      {/* Компактная панель переключения дат */}
      <div
        style={{
          background: 'var(--bg)',
          borderBottom: '1px solid var(--divider)',
          flexShrink: 0,
        }}
      >
        <div
          className="responsive-body"
          style={{
            display: 'flex',
            alignItems: 'center',
            padding: '4px max(4px, calc(var(--margin-h, 16px) - 6px))',
          }}
        >
          <button
            type="button"
            className="icon-btn"
            title={mode === 'week' ? 'Предыдущая неделя' : 'Предыдущий день'}
            aria-label={mode === 'week' ? 'Предыдущая неделя' : 'Предыдущий день'}
            onClick={() => shift(mode === 'week' ? -7 : -1)}
          >
            <ChevronLeft size={16} />
          </button>

          <div
            className="tabular"
            style={{
              flex: 1,
              textAlign: 'center',
              fontSize: '12.5px',
              fontWeight: 600,
              color: 'var(--text-primary)',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            {mode === 'week' ? weekLabel : dayLabel}
          </div>

          <button
            type="button"
            className="icon-btn"
            title={mode === 'week' ? 'Следующая неделя' : 'Следующий день'}
            aria-label={mode === 'week' ? 'Следующая неделя' : 'Следующий день'}
            onClick={() => shift(mode === 'week' ? 7 : 1)}
          >
            <ChevronRight size={16} />
          </button>
        </div>
        {mode === 'day' && (
          <div className="responsive-body week-strip" role="group" aria-label="Дни недели">
            {['ПН', 'ВТ', 'СР', 'ЧТ', 'ПТ', 'СБ', 'ВС'].map((label, index) => {
              const key = dayKeyPlus(selectedWeekKey, index);
              const date = collegeTime(collegeMidnightMsOfDayKey(key));
              return (
                <button
                  key={key}
                  type="button"
                  aria-label={fullDateRu(date.weekday, date.day, date.month)}
                  aria-pressed={key === selectedDayKey}
                  aria-current={key === todayKey ? 'date' : undefined}
                  onClick={() => setSelectedDayKey(key)}
                >
                  {label}
                  <strong className="tabular">{date.day}</strong>
                </button>
              );
            })}
          </div>
        )}
      </div>

      <div className="screen-scroll" ref={scrollRef}>
        <div className="responsive-body">
          {!group ? (
            <div style={{ padding: '24px', textAlign: 'center' }}>
              Группа не выбрана.
            </div>
          ) : mode === 'day' ? (
            <DaySchedulePane
              group={group}
              dayKey={selectedDayKey}
              nowMs={nowMs}
              syncService={syncService}
              onSelectLesson={setSelectedLesson}
            />
          ) : (
            <WeekSchedulePane
              group={group}
              weekKey={selectedWeekKey}
              nowMs={nowMs}
              syncService={syncService}
              onSelectLesson={setSelectedLesson}
            />
          )}
        </div>
      </div>

      <LessonDetailsDialog
        lesson={selectedLesson}
        onClose={() => setSelectedLesson(null)}
      />
    </>
  );
}

function DaySchedulePane({
  group,
  dayKey,
  nowMs,
  syncService,
  onSelectLesson,
}: {
  group: string;
  dayKey: string;
  nowMs: number;
  syncService: ReturnType<typeof useApp>['syncService'];
  onSelectLesson: (l: Lesson) => void;
}) {
  const { lessons, loading, error } = useDayLessons(group, dayKey);
  const [archiveLoading, setArchiveLoading] = useState(false);
  const [archiveError, setArchiveError] = useState<string | null>(null);

  useEffect(() => {
    setArchiveError(null);
    setArchiveLoading(false);
  }, [dayKey, group]);

  async function handleLoadArchive() {
    setArchiveLoading(true);
    setArchiveError(null);
    try {
      const weekStart = weekStartKeyOf(collegeMidnightMsOfDayKey(dayKey));
      const exists = await syncService.archiveWeekExists(weekStart);
      if (!exists) {
        setArchiveLoading(false);
        setArchiveError(
          'Эта неделя недоступна на сайте колледжа (нет в архиве).',
        );
        return;
      }
      await syncService.fetchArchiveWeek({ group, weekStartKey: weekStart });
      setArchiveLoading(false);
    } catch (err) {
      setArchiveLoading(false);
      setArchiveError(
        err instanceof AppError
          ? err.userMessage
          : 'Не удалось загрузить архивную неделю.',
      );
    }
  }

  if (loading) {
    return (
      <div style={{ padding: '40px', display: 'flex', justifyContent: 'center' }}>
        <span className="spinner" />
      </div>
    );
  }
  if (error) {
    return (
      <div style={{ padding: '24px', textAlign: 'center' }}>
        Ошибка загрузки расписания.
      </div>
    );
  }
  if (lessons.length === 0) {
    return (
      <EmptyDayCard
        dayKey={dayKey}
        nowMs={nowMs}
        archiveLoading={archiveLoading}
        archiveError={archiveError}
        onLoadArchive={() => void handleLoadArchive()}
      />
    );
  }

  const next = lessons.reduce<Lesson | null>((best, l) => {
    if (l.startMs > nowMs && (!best || l.startMs < best.startMs)) return l;
    return best;
  }, null);

  return (
    <DayLessonList
      lessons={lessons}
      nowMs={nowMs}
      highlightNextStartMs={next?.startMs ?? null}
      onSelectLesson={onSelectLesson}
    />
  );
}

function WeekSchedulePane({
  group,
  weekKey,
  nowMs,
  syncService,
  onSelectLesson,
}: {
  group: string;
  weekKey: string;
  nowMs: number;
  syncService: ReturnType<typeof useApp>['syncService'];
  onSelectLesson: (l: Lesson) => void;
}) {
  const fromMs = collegeMidnightMsOfDayKey(weekKey);
  const toMs = collegeMidnightMsOfDayKey(dayKeyPlus(weekKey, 7));
  const { lessons, loading, error } = useRangeLessons(group, fromMs, toMs);
  const [archiveLoading, setArchiveLoading] = useState(false);
  const [archiveError, setArchiveError] = useState<string | null>(null);

  useEffect(() => {
    setArchiveError(null);
    setArchiveLoading(false);
  }, [weekKey, group]);

  async function handleLoadArchive() {
    setArchiveLoading(true);
    setArchiveError(null);
    try {
      const exists = await syncService.archiveWeekExists(weekKey);
      if (!exists) {
        setArchiveLoading(false);
        setArchiveError(
          'Эта неделя недоступна на сайте колледжа (нет в архиве).',
        );
        return;
      }
      await syncService.fetchArchiveWeek({ group, weekStartKey: weekKey });
      setArchiveLoading(false);
    } catch (err) {
      setArchiveLoading(false);
      setArchiveError(
        err instanceof AppError
          ? err.userMessage
          : 'Не удалось загрузить архивную неделю.',
      );
    }
  }

  if (loading) {
    return (
      <div style={{ padding: '40px', display: 'flex', justifyContent: 'center' }}>
        <span className="spinner" />
      </div>
    );
  }
  if (error) {
    return (
      <div style={{ padding: '24px', textAlign: 'center' }}>
        Ошибка загрузки расписания.
      </div>
    );
  }
  if (lessons.length === 0) {
    return (
      <EmptyDayCard
        dayKey={weekKey}
        nowMs={nowMs}
        archiveLoading={archiveLoading}
        archiveError={archiveError}
        onLoadArchive={() => void handleLoadArchive()}
      />
    );
  }

  const todayKey = dayKeyOf(nowMs);
  const byDay = new Map<string, Lesson[]>();
  for (let i = 0; i < 7; i++) {
    byDay.set(dayKeyPlus(weekKey, i), []);
  }
  for (const l of lessons) {
    byDay.get(l.dayKey)?.push(l);
  }

  return (
    <div>
      {Array.from({ length: 7 }, (_, i) => {
        const dKey = dayKeyPlus(weekKey, i);
        const dayLessons = byDay.get(dKey) ?? [];
        const t = collegeTime(collegeMidnightMsOfDayKey(dKey));
        const isToday = dKey === todayKey;

        return (
          <div key={dKey}>
            <div
              style={{
                padding: `${i === 0 ? 6 : 14}px calc(var(--margin-h, 16px) + 2px) 5px`,
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
              }}
            >
              {isToday && (
                <span
                  style={{
                    width: '6px',
                    height: '6px',
                    borderRadius: '50%',
                    background: 'var(--accent)',
                    flexShrink: 0,
                  }}
                />
              )}
              <span
                style={{
                  flex: 1,
                  fontSize: '12.5px',
                  fontWeight: 600,
                  color: isToday ? 'var(--accent)' : 'var(--text-primary)',
                }}
              >
                {fullDateRu(t.weekday, t.day, t.month)}
              </span>
              {dayLessons.length === 0 ? (
                <span style={{ fontSize: '11px', color: 'var(--text-tertiary)' }}>
                  нет пар
                </span>
              ) : (
                <LinearBadge label={String(dayLessons.length)} tabularFigures />
              )}
            </div>

            {dayLessons.length > 0 && (
              <DayLessonList
                lessons={dayLessons}
                nowMs={nowMs}
                onSelectLesson={onSelectLesson}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}

function EmptyDayCard({
  dayKey,
  nowMs,
  archiveLoading,
  archiveError,
  onLoadArchive,
}: {
  dayKey: string;
  nowMs: number;
  archiveLoading: boolean;
  archiveError: string | null;
  onLoadArchive: () => void;
}) {
  const todayKey = dayKeyOf(nowMs);
  const isPast = dayKey < todayKey;

  return (
    <div
      style={{
        padding: '28px 24px',
        display: 'flex',
        justifyContent: 'center',
      }}
    >
      <div style={{ width: '100%', maxWidth: '360px' }}>
        <LinearSurface padding="24px 20px">
          <div style={{ textAlign: 'center' }}>
            {isPast ? (
              <Archive
                size={22}
                style={{ color: 'var(--text-secondary)', marginBottom: '8px' }}
              />
            ) : (
              <CalendarCheck
                size={22}
                style={{ color: 'var(--text-secondary)', marginBottom: '8px' }}
              />
            )}
            <div style={{ fontSize: '13px', fontWeight: 600 }}>
              {isPast ? 'Занятий в этот день не найдено' : 'Занятий нет'}
            </div>
            <div
              style={{
                fontSize: '12px',
                color: 'var(--text-secondary)',
                marginTop: '4px',
              }}
            >
              {isPast
                ? 'Расписание за прошлые недели можно загрузить из архива колледжа.'
                : 'В этот день учебных пар не запланировано.'}
            </div>

            {archiveLoading ? (
              <div style={{ marginTop: '14px', display: 'flex', justifyContent: 'center' }}>
                <span className="spinner" />
              </div>
            ) : (
              isPast && (
                <div style={{ marginTop: '14px' }}>
                  <button
                    type="button"
                    className="btn-filled"
                    onClick={onLoadArchive}
                  >
                    <CloudDownload size={14} />
                    <span>Загрузить архивную неделю</span>
                  </button>
                </div>
              )
            )}

            {archiveError && (
              <div
                style={{
                  marginTop: '10px',
                  fontSize: '12px',
                  color: 'var(--status-danger)',
                }}
              >
                {archiveError}
              </div>
            )}
          </div>
        </LinearSurface>
      </div>
    </div>
  );
}
