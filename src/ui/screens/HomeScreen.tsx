/**
 * Главный экран PWA (`HomeScreen`) — точный перенос `lib/ui/screens/home_screen.dart`:
 *  - компактная шапка с выровненной по горизонтали кнопкой синхронизации справа;
 *  - карточка текущей группы и даты (без блока учебных недель и без карточек синхронизации/обновления);
 *  - панель текущей/следующей пары или активной перемены с секундным таймером и плавной полосой прогресса Anime.js;
 *  - список пар на сегодня с индикаторами перемен.
 */

import { useRef, useState, type ReactNode } from 'react';
import {
  ArrowLeftRight,
  CalendarCheck,
  CircleAlert,
  Clock,
  DoorOpen,
  RefreshCw,
  Timer,
  User,
  Users,
  WifiOff,
} from 'lucide-react';
import {
  countdownText,
  formatDurationHm,
  hoursMinutesLeft,
  resolveDayTimerStatus,
} from '../../core/countdown';
import { fullDateRu, hhmm } from '../../core/ruDates';
import { collegeTime, dayKeyOf, dayKeyPlus, collegeMidnightMsOfDayKey } from '../../core/tz';
import type { Lesson } from '../../schedule/models';
import { useApp, useDayLessons, useRangeLessons } from '../../state/AppContext';
import { LessonDetailsDialog } from '../components/LessonDetailsDialog';
import { DayLessonList } from '../components/LessonCard';
import { LinearBadge, LinearSurface } from '../components/LinearUi';
import {
  pulseElement,
  useProgressAnimation,
  useStaggerList,
} from '../motion';

export function HomeScreen() {
  const {
    group,
    nowMs,
    online,
    syncRunning,
    runSync,
    openGroupPickerModal,
  } = useApp();

  const todayKey = dayKeyOf(nowMs);
  const { lessons, loading, error } = useDayLessons(group, todayKey);
  const [selectedLesson, setSelectedLesson] = useState<Lesson | null>(null);

  const listRef = useRef<HTMLDivElement | null>(null);
  const syncBtnRef = useRef<HTMLButtonElement | null>(null);

  useStaggerList(listRef, `${group ?? 'none'}-${todayKey}-${lessons.length}`);

  const { lessons: later } = useRangeLessons(
    group,
    collegeMidnightMsOfDayKey(dayKeyPlus(todayKey, 1)),
    collegeMidnightMsOfDayKey(dayKeyPlus(todayKey, 8)),
  );
  const nextLesson = lessons.reduce<Lesson | null>((best, l) => {
    if (l.startMs > nowMs && (!best || l.startMs < best.startMs)) return l;
    return best;
  }, null);

  async function handleSyncClick() {
    if (syncRunning) return;
    await runSync({ force: true });
    pulseElement(syncBtnRef.current);
  }

  const t = collegeTime(nowMs);
  const dateLabel = fullDateRu(t.weekday, t.day, t.month);

  return (
    <>
      <header className="linear-appbar">
        <div
          className="linear-appbar-inner"
          style={{
            paddingRight: 'max(4px, calc(var(--margin-h, 16px) - 8px))',
          }}
        >
          <h1 className="appbar-title">Расписание НХТК</h1>
          {group && (
            <button
              ref={syncBtnRef}
              type="button"
              className="icon-btn"
              title="Синхронизировать расписание"
              aria-label="Синхронизировать расписание"
              disabled={syncRunning}
              onClick={() => void handleSyncClick()}
            >
              {syncRunning ? (
                <span className="spinner" style={{ width: '15px', height: '15px' }} />
              ) : (
                <RefreshCw size={15.5} />
              )}
            </button>
          )}
        </div>
      </header>

      <div className="screen-scroll" ref={listRef}>
        <div className="responsive-body">
          {!online && (
            <LinearSurface
              margin="0 var(--margin-h, 16px) 6px"
              padding="8px 12px"
              borderColor="var(--status-warning-border)"
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <WifiOff
                  size={14}
                  style={{ color: 'var(--status-warning)', flexShrink: 0 }}
                />
                <span style={{ fontSize: '12px', color: 'var(--text-primary)' }}>
                  Офлайн-режим · показано сохранённое расписание
                </span>
              </div>
            </LinearSurface>
          )}

          {group ? (
            <>
              {/* Компактная карточка группы и текущей даты (без блока учебных недель) */}
              <LinearSurface
                margin="4px var(--margin-h, 16px)"
                padding="9px 8px 9px 12px"
                animItem
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <div
                    style={{
                      width: '28px',
                      height: '28px',
                      borderRadius: '6px',
                      background: 'var(--elevated)',
                      border: '1px solid var(--border-subtle)',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      color: 'var(--accent)',
                      flexShrink: 0,
                    }}
                  >
                    <Users size={14} />
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div
                      className="tabular"
                      style={{
                        fontSize: '13.5px',
                        fontWeight: 600,
                        color: 'var(--text-primary)',
                        lineHeight: 1.3,
                      }}
                    >
                      Группа {group}
                    </div>
                    <div
                      style={{
                        fontSize: '12px',
                        color: 'var(--text-secondary)',
                        marginTop: '1px',
                      }}
                    >
                      {dateLabel}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="icon-btn"
                    title="Сменить группу"
                    aria-label="Сменить группу"
                    onClick={openGroupPickerModal}
                  >
                    <ArrowLeftRight size={15} />
                  </button>
                </div>
              </LinearSurface>

              {loading ? (
                <div
                  style={{
                    padding: '40px',
                    display: 'flex',
                    justifyContent: 'center',
                  }}
                >
                  <span className="spinner" />
                </div>
              ) : error ? (
                <LinearSurface
                  margin="4px var(--margin-h, 16px)"
                  borderColor="var(--status-danger-border)"
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <CircleAlert
                      size={16}
                      style={{ color: 'var(--status-danger)', flexShrink: 0 }}
                    />
                    <span style={{ fontSize: '12px' }}>{error}</span>
                  </div>
                </LinearSurface>
              ) : (
                <>
                  <NextLessonHero
                    lessons={lessons}
                    nowMs={nowMs}
                    onSelectLesson={setSelectedLesson}
                  />

                  <div
                    style={{
                      padding: '12px calc(var(--margin-h, 16px) + 2px) 6px',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '6px',
                    }}
                  >
                    <span
                      style={{
                        fontSize: '12px',
                        fontWeight: 600,
                        color: 'var(--text-secondary)',
                      }}
                    >
                      Занятия сегодня
                    </span>
                    <LinearBadge label={String(lessons.length)} tabularFigures />
                  </div>

                  {lessons.length === 0 ? (
                    <LinearSurface
                      margin="4px var(--margin-h, 16px)"
                      padding="24px 16px"
                      animItem
                    >
                      <div style={{ textAlign: 'center' }}>
                        <CalendarCheck
                          size={22}
                          style={{
                            color: 'var(--text-secondary)',
                            marginBottom: '8px',
                          }}
                        />
                        <div
                          style={{
                            fontSize: '13px',
                            fontWeight: 600,
                            color: 'var(--text-primary)',
                          }}
                        >
                          Сегодня занятий нет
                        </div>
                        <div
                          style={{
                            fontSize: '12px',
                            color: 'var(--text-secondary)',
                            marginTop: '4px',
                          }}
                        >
                          Другие учебные дни доступны во вкладке «Расписание».
                        </div>
                      </div>
                    </LinearSurface>
                  ) : (
                    <DayLessonList
                      lessons={lessons}
                      nowMs={nowMs}
                      highlightNextStartMs={nextLesson?.startMs ?? null}
                      onSelectLesson={setSelectedLesson}
                    />
                  )}
                  {later.length > 0 && (
                    <LinearSurface margin="16px var(--margin-h)" padding="16px">
                      <strong>В следующие 7 дней</strong>
                      {later.slice(0, 3).map((lesson, index) => {
                        const date = collegeTime(lesson.startMs);
                        return (
                          <button className="upcoming-row" type="button" key={index}
                            onClick={() => setSelectedLesson(lesson)}>
                            <span>{date.day}.{String(date.month).padStart(2, '0')} · {hhmm(date.hour, date.minute)}</span>
                            {lesson.subject} {lesson.roomsText && ' · ' + lesson.roomsText}
                          </button>
                        );
                      })}
                    </LinearSurface>
                  )}
                </>
              )}
            </>
          ) : (
            <div
              style={{
                padding: '24px',
                textAlign: 'center',
                color: 'var(--text-secondary)',
              }}
            >
              Выберите учебную группу в настройках.
            </div>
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

function NextLessonHero({
  lessons,
  nowMs,
  onSelectLesson,
}: {
  lessons: Lesson[];
  nowMs: number;
  onSelectLesson: (l: Lesson) => void;
}) {
  const status = resolveDayTimerStatus(lessons, nowMs);
  const hero = status.currentLesson ?? status.nextLesson;
  const progressBarRef = useRef<HTMLDivElement | null>(null);

  useProgressAnimation(progressBarRef, status.progressRatio);

  if (!hero) return null;

  const isCurrent = status.phase === 'inLesson';
  const isBreak = status.phase === 'onBreak';

  const start = collegeTime(hero.startMs);
  const end = collegeTime(hero.endMs);
  const timeText = `${hhmm(start.hour, start.minute)}–${hhmm(end.hour, end.minute)}`;

  let statusColor: string;
  let borderColor: string;
  let statusLabel: string;
  let timerTitle: string;
  let digitalClock: string;
  let secondaryHint: string | null = null;

  if (isCurrent) {
    statusColor = 'var(--status-live)';
    borderColor = 'var(--status-live-border)';
    statusLabel = 'Идёт сейчас';
    const leftHm = hoursMinutesLeft(nowMs, hero.endMs, { liveSeconds: true });
    digitalClock = countdownText(nowMs, hero.endMs);
    timerTitle = `Конец пары через ${leftHm}`;

    if (status.nextBreakAfterCurrentMs != null && status.nextLesson) {
      const nextRooms = status.nextLesson.roomsText;
      const roomHint = nextRooms ? ` · далее ауд. ${nextRooms}` : '';
      secondaryHint = `Затем перемена ${formatDurationHm(status.nextBreakAfterCurrentMs)}${roomHint}`;
    }
  } else if (isBreak && status.previousLesson) {
    statusColor = 'var(--status-warning)';
    borderColor = 'var(--status-warning-border)';
    const breakStart = collegeTime(status.previousLesson.endMs);
    const breakEnd = collegeTime(hero.startMs);
    const totalBreak = formatDurationHm(status.breakTotalMs ?? 0);
    statusLabel = `Сейчас перемена · ${hhmm(breakStart.hour, breakStart.minute)}–${hhmm(breakEnd.hour, breakEnd.minute)} (${totalBreak})`;
    const leftHm = hoursMinutesLeft(nowMs, hero.startMs, { liveSeconds: true });
    digitalClock = countdownText(nowMs, hero.startMs);
    timerTitle = `Перемена закончится через ${leftHm}`;
  } else {
    statusColor = 'var(--accent)';
    borderColor = 'var(--accent-border)';
    statusLabel = 'Следующая пара';
    const leftHm = hoursMinutesLeft(nowMs, hero.startMs, { liveSeconds: true });
    digitalClock = countdownText(nowMs, hero.startMs);
    timerTitle = `Начнётся через ${leftHm}`;
  }

  return (
    <LinearSurface
      margin="4px var(--margin-h, 16px)"
      padding="14px"
      borderColor={borderColor}
      leftStripeColor={statusColor}
      onClick={() => onSelectLesson(hero)}
      animItem
    >
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          gap: '6px',
        }}
      >
        <LinearBadge
          label={statusLabel}
          dotColor={statusColor}
          foregroundColor="var(--text-primary)"
          backgroundColor="var(--elevated)"
          borderColor="var(--border-strong)"
          tabularFigures
        />
        {hero.pairNo != null && (
          <LinearBadge label={`${hero.pairNo} пара`} tabularFigures />
        )}
      </div>

      <div style={{ marginTop: '10px' }}>
        {isBreak && (
          <div
            style={{
              fontSize: '11px',
              fontWeight: 500,
              color: 'var(--text-secondary)',
              marginBottom: '2px',
            }}
          >
            Далее по расписанию:
          </div>
        )}
        <div
          style={{
            fontSize: '15px',
            fontWeight: 600,
            color: 'var(--text-primary)',
            lineHeight: 1.32,
          }}
        >
          {hero.subject}
        </div>
      </div>

      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: '4px 12px',
          marginTop: '8px',
        }}
      >
        <HeroMeta icon={<Clock size={12.5} />} text={timeText} tabular />
        {hero.roomsText && (
          <HeroMeta icon={<DoorOpen size={12.5} />} text={hero.roomsText} />
        )}
        {hero.teachersText && (
          <HeroMeta icon={<User size={12.5} />} text={hero.teachersText} />
        )}
      </div>

      <div
        style={{
          marginTop: '12px',
          padding: '8px 10px',
          borderRadius: '6px',
          background: 'var(--elevated)',
          border: '1px solid var(--border-subtle)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '7px' }}>
          <Timer size={14} style={{ color: statusColor, flexShrink: 0 }} />
          <span
            className="tabular"
            style={{
              flex: 1,
              fontSize: '12.5px',
              fontWeight: 600,
              color: 'var(--text-primary)',
            }}
          >
            {timerTitle}
          </span>
          <span
            className="tabular"
            style={{
              padding: '2px 6px',
              borderRadius: '4px',
              background: 'var(--surface)',
              border: '1px solid var(--border-subtle)',
              color: statusColor,
              fontSize: '11px',
              fontWeight: 600,
            }}
          >
            {digitalClock}
          </span>
        </div>

        {status.progressRatio !== null && (
          <div
            style={{
              marginTop: '7px',
              height: '3px',
              borderRadius: '2px',
              background: 'var(--surface)',
              overflow: 'hidden',
            }}
          >
            <div
              ref={progressBarRef}
              style={{
                height: '100%',
                width: `${Math.round(status.progressRatio * 100)}%`,
                backgroundColor: statusColor,
                borderRadius: '2px',
              }}
            />
          </div>
        )}

        {secondaryHint && (
          <div
            className="tabular"
            style={{
              marginTop: '5px',
              fontSize: '11px',
              color: 'var(--text-secondary)',
            }}
          >
            {secondaryHint}
          </div>
        )}
      </div>
    </LinearSurface>
  );
}

function HeroMeta({
  icon,
  text,
  tabular = false,
}: {
  icon: ReactNode;
  text: string;
  tabular?: boolean;
}) {
  return (
    <span
      className={tabular ? 'tabular' : undefined}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '5px',
        fontSize: '12px',
        fontWeight: 500,
        color: 'var(--text-secondary)',
      }}
    >
      <span style={{ color: 'var(--text-tertiary)', display: 'inline-flex' }}>
        {icon}
      </span>
      <span>{text}</span>
    </span>
  );
}
