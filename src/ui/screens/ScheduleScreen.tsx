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
  ChevronLeft,
  ChevronRight,
  CloudDownload,
  History,
} from 'lucide-react';
import { AppError } from '../../core/errors';
import { PageHeading } from '../components/PageHeading';
import { dayMonthRu, fullDateRu, hhmm } from '../../core/ruDates';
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

  const [mode, setMode] = useState<'day' | 'week'>('day');
  const [selectedDayKey, setSelectedDayKey] = useState<string>(() => todayKey);
  const selectedWeekKey = weekStartKeyOf(collegeMidnightMsOfDayKey(selectedDayKey));
  const [selectedLesson, setSelectedLesson] = useState<Lesson | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const shift = useCallback(
    (days: number) => setSelectedDayKey(current => dayKeyPlus(current, days)), []);
  const previousDay = useRef(todayKey);
  useEffect(() => {
    const previous = previousDay.current;
    previousDay.current = todayKey;
    setSelectedDayKey(day => day === previous ? todayKey : day);
  }, [todayKey]);

  // Навигация клавишами ← / → на компьютере
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || document.querySelector('[aria-modal=true]')) return;
      if (e.key === 'ArrowLeft') shift(mode === 'week' ? -7 : -1);
      if (e.key === 'ArrowRight') shift(mode === 'week' ? 7 : 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mode, shift]);

  const day = collegeTime(collegeMidnightMsOfDayKey(selectedDayKey));
  const monthLabel = ['Январь','Февраль','Март','Апрель','Май','Июнь',
    'Июль','Август','Сентябрь','Октябрь','Ноябрь','Декабрь'][day.month-1] + ' ' + day.year;
  const monday = collegeTime(collegeMidnightMsOfDayKey(selectedWeekKey));
  const sunday = collegeTime(
    collegeMidnightMsOfDayKey(dayKeyPlus(selectedWeekKey, 6)),
  );
  const weekLabel = `${dayMonthRu(monday.day, monday.month)} — ${dayMonthRu(sunday.day, sunday.month)} ${sunday.year}`;

  useStaggerList(scrollRef, mode + selectedDayKey);

  return (
    <>
      <div className="campus-page schedule-page screen-scroll" ref={scrollRef}>
        <div className="responsive-body">
          <PageHeading title="Расписание" caption={
            <button className="caption-link" onClick={openGroupPickerModal} aria-label="Сменить группу">Группа {group}</button>}
            action={<button className="round-action" aria-label="Изменения" onClick={openChangesModal}><History size={21} /></button>} />
          {!online && <div className="campus-warning">Офлайн-режим · показано сохранённое расписание</div>}
          <LinearSegmentedControl<'day' | 'week'> ariaLabel="Режим просмотра расписания"
            selected={mode} onChange={setMode} segments={[
              {value: 'day', label:'День'},
              {value: 'week', label:'Неделя'}
            ]} />
          <div className="schedule-month">
            <button type="button" className="icon-btn" aria-label={mode === 'week' ? 'Предыдущая неделя' : 'Предыдущий день'}
              onClick={() => shift(mode === 'week' ? -7 : -1)}><ChevronLeft size={18}/></button>
            <strong>{mode === 'week' ? weekLabel : monthLabel}</strong>
            <button type="button" className="icon-btn" aria-label={mode === 'week' ? 'Следующая неделя' : 'Следующий день'}
              onClick={() => shift(mode === 'week' ? 7 : 1)}><ChevronRight size={18}/></button>
            <button className="campus-link" aria-label="К текущему дню" onClick={() => setSelectedDayKey(todayKey)}>Сегодня</button>
          </div>
        {mode === 'day' && (
          <div className="responsive-body week-strip" role="group" aria-label="Дни недели">
            {['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'].map((label, index) => {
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

  const current = lessons.some(l => l.startMs <= nowMs && l.endMs > nowMs);
  const next = current ? null : lessons.find(l => l.startMs > nowMs);
  const lastTime = collegeTime(lessons.reduce((last,l) => Math.max(last,l.endMs),0));
  const d = collegeTime(collegeMidnightMsOfDayKey(dayKey));
  const pairs = new Set(lessons.map(l => l.startMs)).size;
  return <>
    <div className="campus-section schedule-day">
      <h2>{fullDateRu(d.weekday,d.day,d.month)}</h2>
      <span>{pairs} {pairs===1 ? 'пара': pairs>1 && pairs<5 ? 'пары':'пар'}</span>
    </div>
    <DayLessonList lessons={lessons} nowMs={nowMs} highlightNextStartMs={next?.startMs ?? null}
      onSelectLesson={onSelectLesson}/>
    <div className="schedule-end">Конец занятий<strong>{hhmm(lastTime.hour,lastTime.minute)}</strong></div>
  </>;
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
