/**
 * Карточка учебного занятия (`LessonCard`), индикатор перемены (`BreakIndicator`)
 * и сборщик дневного списка с переменами (`DayLessonList`) —
 * точный порт `lib/ui/widgets/lesson_card.dart` и `lib/ui/widgets/break_indicator.dart`.
 */

import type { ReactNode } from 'react';
import { Coffee } from 'lucide-react';
import {
  countdownText,
  formatDurationHm,
  hoursMinutesLeft,
  lessonState,
} from '../../core/countdown';
import { hhmm } from '../../core/ruDates';
import { collegeTime } from '../../core/tz';
import type { Lesson } from '../../schedule/models';
import { LinearSurface } from './LinearUi';

export function LessonCard({
  lesson,
  nowMs,
  isNext = false,
  onClick,
}: {
  lesson: Lesson;
  nowMs: number;
  isNext?: boolean;
  onClick?: () => void;
}) {
  const state = lessonState(nowMs, lesson);
  const start = collegeTime(lesson.startMs);
  const end = collegeTime(lesson.endMs);
  const startStr = hhmm(start.hour, start.minute);
  const endStr = hhmm(end.hour, end.minute);

  const group = lesson.groupName;
  return (
    <button type="button" data-anim-item className="lesson-row" data-state={state}
            data-next={isNext} onClick={onClick}
            title={lesson.pairNo ? 'Пара № ' + lesson.pairNo : undefined}>
      <span className="lesson-times tabular">
        <strong>{startStr}</strong><span>{endStr}</span>
      </span>
      <span className="lesson-description">
        <strong>{group ? 'Группа ' + group : lesson.subject}</strong>
        {(group || lesson.teachersText) && <span>{group ? lesson.subject : lesson.teachersText}</span>}
        {lesson.markers.length > 0 && <small>{lesson.markers.join(' · ')}</small>}
      </span>
      {lesson.roomsText && <strong className="lesson-room">{lesson.roomsText}</strong>}
    </button>
  );
}

export function BreakIndicator({
  startMs,
  endMs,
  nowMs,
}: {
  startMs: number;
  endMs: number;
  nowMs: number;
}) {
  const totalMs = endMs - startMs;
  if (totalMs <= 0) return null;

  const isCurrentBreak = nowMs >= startMs && nowMs < endMs;
  const start = collegeTime(startMs);
  const end = collegeTime(endMs);
  const rangeLabel = `${hhmm(start.hour, start.minute)}–${hhmm(end.hour, end.minute)}`;
  const totalLabel = formatDurationHm(totalMs);

  if (isCurrentBreak) {
    const leftLabel = hoursMinutesLeft(nowMs, endMs, { liveSeconds: true });
    const digital = countdownText(nowMs, endMs);

    return (
      <LinearSurface
        margin="6px var(--margin-h, 16px)"
        padding="9px 12px"
        borderColor="var(--status-warning-border)"
        leftStripeColor="var(--status-warning)"
        animItem
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '9px' }}>
          <Coffee
            size={15}
            style={{ color: 'var(--status-warning)', flexShrink: 0 }}
          />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div
              className="tabular"
              style={{
                fontSize: '12.5px',
                fontWeight: 600,
                color: 'var(--text-primary)',
              }}
            >
              Сейчас перемена ({rangeLabel})
            </div>
            <div
              className="tabular"
              style={{
                fontSize: '12px',
                fontWeight: 500,
                color: 'var(--status-warning)',
                marginTop: '1.5px',
              }}
            >
              До следующей пары: {leftLabel} ({digital})
            </div>
          </div>
        </div>
      </LinearSurface>
    );
  }

  return (
    <div
      data-anim-item="true"
      style={{
        padding: '2px calc(var(--margin-h, 16px) + 14px)',
        display: 'flex',
        alignItems: 'center',
        gap: '5px',
      }}
    >
      <span
        style={{
          width: '1px',
          height: '12px',
          background: 'var(--border-strong)',
          marginRight: '5px',
          flexShrink: 0,
        }}
      />
      <Coffee size={11.5} style={{ color: 'var(--text-tertiary)', flexShrink: 0 }} />
      <span
        className="tabular"
        style={{
          fontSize: '11px',
          fontWeight: 500,
          color: 'var(--text-tertiary)',
        }}
      >
        Перемена {totalLabel} · {rangeLabel}
      </span>
    </div>
  );
}

export function DayLessonList({
  lessons,
  nowMs,
  highlightNextStartMs,
  onSelectLesson,
}: {
  lessons: Lesson[];
  nowMs: number;
  highlightNextStartMs?: number | null;
  onSelectLesson: (lesson: Lesson) => void;
}) {
  const nodes: ReactNode[] = [];
  let maxEndSoFar: number | null = null;

  lessons.forEach((lesson, idx) => {
    if (maxEndSoFar !== null && lesson.startMs > maxEndSoFar) {
      nodes.push(
        <BreakIndicator
          key={`break-${maxEndSoFar}-${lesson.startMs}`}
          startMs={maxEndSoFar}
          endMs={lesson.startMs}
          nowMs={nowMs}
        />,
      );
    }

    nodes.push(
      <LessonCard
        key={`lesson-${lesson.startMs}-${lesson.endMs}-${idx}`}
        lesson={lesson}
        nowMs={nowMs}
        isNext={
          highlightNextStartMs != null &&
          lesson.startMs === highlightNextStartMs &&
          lessonState(nowMs, lesson) === 'upcoming'
        }
        onClick={() => onSelectLesson(lesson)}
      />,
    );

    if (maxEndSoFar === null || lesson.endMs > maxEndSoFar) {
      maxEndSoFar = lesson.endMs;
    }
  });

  return <>{nodes}</>;
}
