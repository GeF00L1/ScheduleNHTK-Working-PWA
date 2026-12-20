/**
 * Карточка учебного занятия (`LessonCard`), индикатор перемены (`BreakIndicator`)
 * и сборщик дневного списка с переменами (`DayLessonList`) —
 * точный порт `lib/ui/widgets/lesson_card.dart` и `lib/ui/widgets/break_indicator.dart`.
 */

import type { ReactNode } from 'react';
import { Check, Clock, Coffee, DoorOpen, User, Users } from 'lucide-react';
import {
  countdownText,
  formatDurationHm,
  hoursMinutesLeft,
  lessonState,
} from '../../core/countdown';
import { hhmm } from '../../core/ruDates';
import { collegeTime } from '../../core/tz';
import type { Lesson } from '../../schedule/models';
import { LinearBadge, LinearSurface } from './LinearUi';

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

  let borderColor: string | undefined;
  let stripeColor: string | undefined;
  if (state === 'current') {
    borderColor = 'var(--accent-border)';
    stripeColor = 'var(--accent)';
  } else if (state === 'upcoming' && isNext) {
    borderColor = 'var(--accent-border)';
    stripeColor = 'var(--accent)';
  }

  const pairBg =
    state === 'current'
      ? 'var(--accent-subtle)'
      : isNext && state === 'upcoming'
        ? 'var(--accent-subtle)'
        : 'var(--elevated)';

  const pairBorder =
    state === 'current' ? 'var(--accent-border)' : 'var(--border-subtle)';

  const pairFg =
    state === 'current'
      ? 'var(--accent)'
      : isNext && state === 'upcoming'
        ? 'var(--accent)'
        : 'var(--text-secondary)';

  return (
    <LinearSurface
      margin="6px var(--margin-h, 16px)"
      padding="16px 12px"
      borderColor={borderColor}
      leftStripeColor={stripeColor}
      onClick={onClick}
      animItem
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'flex-start',
          gap: '12px',
          opacity: state === 'past' ? 0.52 : 1,
        }}
      >
        {/* Колонка номера пары и времени (табличные цифры) */}
        <div style={{ width: '50px', flexShrink: 0 }}>
          <span
            className="tabular"
            style={{
              display: 'inline-block',
              padding: '1.5px 5.5px',
              borderRadius: '4px',
              background: pairBg,
              border: `1px solid ${pairBorder}`,
              color: pairFg,
              fontSize: '11px',
              fontWeight: 600,
              lineHeight: 1.25,
            }}
          >
            {lesson.pairNo != null ? `#${lesson.pairNo}` : '—'}
          </span>
          <div
            className="tabular"
            style={{
              marginTop: '5px',
              fontSize: '12px',
              fontWeight: 600,
              color: 'var(--text-primary)',
              lineHeight: 1.3,
            }}
          >
            {startStr}
          </div>
          <div
            className="tabular"
            style={{
              fontSize: '11px',
              fontWeight: 500,
              color: 'var(--text-tertiary)',
              lineHeight: 1.25,
            }}
          >
            {endStr}
          </div>
        </div>

        {/* Основная информация о занятии */}
        <div style={{ flex: 1, minWidth: 0 }}>
          <div
            style={{
              fontSize: '16px',
              fontWeight: 500,
              color: 'var(--text-primary)',
              lineHeight: 1.33,
              wordBreak: 'break-word',
            }}
          >
            {lesson.subject}
          </div>

          {(lesson.groupName || lesson.roomsText || lesson.teachersText || lesson.markers.length > 0) && (
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                gap: '4px 10px',
                marginTop: '6px',
              }}
            >
              {lesson.groupName && (
                <MetaInline icon={<Users size={12.5} />} text={`Группа ${lesson.groupName}`} />
              )}
              {lesson.roomsText && (
                <MetaInline icon={<DoorOpen size={12.5} />} text={lesson.roomsText} />
              )}
              {lesson.teachersText && (
                <MetaInline icon={<User size={12.5} />} text={lesson.teachersText} />
              )}
              {lesson.markers.map((m, idx) => (
                <LinearBadge key={`${m}-${idx}`} label={m} />
              ))}
            </div>
          )}

          {state === 'current' && (
            <div
              className="tabular"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                marginTop: '7px',
                fontSize: '11px',
                fontWeight: 500,
                color: 'var(--accent)',
              }}
            >
              <span
                style={{
                  width: '6px',
                  height: '6px',
                  borderRadius: '50%',
                  background: 'var(--accent)',
                  flexShrink: 0,
                }}
              />
              <span>
                Идёт сейчас · закончится через{' '}
                {hoursMinutesLeft(nowMs, lesson.endMs, { liveSeconds: true })} (в{' '}
                {endStr})
              </span>
            </div>
          )}

          {state === 'upcoming' && isNext && (
            <div
              className="tabular"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '5px',
                marginTop: '7px',
                fontSize: '11px',
                fontWeight: 500,
                color: 'var(--accent)',
              }}
            >
              <Clock size={12} style={{ flexShrink: 0 }} />
              <span>
                Следующая · начнётся через{' '}
                {hoursMinutesLeft(nowMs, lesson.startMs, { liveSeconds: true })}
              </span>
            </div>
          )}

          {state === 'past' && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '4px',
                marginTop: '6px',
                fontSize: '11px',
                fontWeight: 500,
                color: 'var(--text-tertiary)',
              }}
            >
              <Check size={12} style={{ flexShrink: 0 }} />
              <span>Завершено</span>
            </div>
          )}
        </div>
      </div>
    </LinearSurface>
  );
}

function MetaInline({ icon, text }: { icon: ReactNode; text: string }) {
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '4px',
        fontSize: '12px',
        color: 'var(--text-secondary)',
        maxWidth: '100%',
      }}
    >
      <span style={{ color: 'var(--text-tertiary)', display: 'inline-flex' }}>
        {icon}
      </span>
      <span
        style={{
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
        }}
      >
        {text}
      </span>
    </span>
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
