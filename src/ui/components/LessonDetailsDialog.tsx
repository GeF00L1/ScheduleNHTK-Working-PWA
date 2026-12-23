/**
 * Модальное окно подробностей занятия (`showLessonDetails` из `lib/ui/widgets/lesson_details.dart`):
 * компактная таблица свойств Linear + переход к курсу в СДО Moodle.
 */

import type { ReactNode } from 'react';
import { Clock, DoorOpen, ExternalLink, Hash, User } from 'lucide-react';

import { fullDateRu, hhmm } from '../../core/ruDates';
import { collegeTime } from '../../core/tz';
import type { Lesson } from '../../schedule/models';
import { LinearBadge, LinearDialog } from './LinearUi';

export function LessonDetailsDialog({
  lesson,
  onClose,
}: {
  lesson: Lesson | null;
  onClose: () => void;
}) {
  if (!lesson) return null;

  const start = collegeTime(lesson.startMs);
  const end = collegeTime(lesson.endMs);
  const dateLabel = `${fullDateRu(start.weekday, start.day, start.month)} ${start.year}`;
  const timeRange = `${hhmm(start.hour, start.minute)}–${hhmm(end.hour, end.minute)}`;

  const rows: {
    icon: ReactNode;
    label: string;
    value: string;
    tabular?: boolean;
  }[] = [
    {
      icon: <Clock size={13.5} />,
      label: 'Время',
      value: timeRange,
      tabular: true,
    },
  ];

  if (lesson.pairNo != null) {
    rows.push({
      icon: <Hash size={13.5} />,
      label: 'Номер пары',
      value: String(lesson.pairNo),
      tabular: true,
    });
  }
  if (lesson.groupName) {
    rows.push({ icon: <User size={13.5} />, label: 'Группа', value: lesson.groupName });
  }
  if (lesson.roomsText) {
    rows.push({
      icon: <DoorOpen size={13.5} />,
      label: lesson.rooms.length > 1 ? 'Аудитории' : 'Аудитория',
      value: lesson.roomsText,
    });
  }
  if (lesson.teachersText) {
    rows.push({
      icon: <User size={13.5} />,
      label: lesson.teachers.length > 1 ? 'Преподаватели' : 'Преподаватель',
      value: lesson.teachersText,
    });
  }

  let courseHref: string | undefined;
  if (lesson.subjectLink) {
    try {
      const course = new URL(lesson.subjectLink);
      if (course.protocol === 'https:' && !course.username && !course.password && !course.port &&
          (course.hostname === 'nhtk-edu.ru' || course.hostname.endsWith('.nhtk-edu.ru'))) {
        courseHref = course.href;
      }
    } catch { /* Unexpected course links are not actionable. */ }
  }
  return (
    <LinearDialog
      open={Boolean(lesson)}
      onClose={onClose}
      title={lesson.pairNo != null ? `Пара № ${lesson.pairNo}` : 'Детали занятия'}
      subtitle={dateLabel}
      actions={
        <>
          <button type="button" className="btn-text" onClick={onClose}>
            Закрыть
          </button>
          {courseHref && (
            <a
              className="btn-filled"
              href={courseHref}
              target="_blank"
              rel="noopener noreferrer"
            >
              <ExternalLink size={14} />
              <span>Открыть курс</span>
            </a>
          )}
        </>
      }
    >
      <div>
        <div
          style={{
            fontSize: '15px',
            fontWeight: 600,
            color: 'var(--text-primary)',
            lineHeight: 1.35,
          }}
        >
          {lesson.subject}
        </div>

        {lesson.markers.length > 0 && (
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: '6px',
              marginTop: '8px',
            }}
          >
            {lesson.markers.map((m, i) => (
              <LinearBadge key={`${m}-${i}`} label={m} />
            ))}
          </div>
        )}

        <div
          style={{
            marginTop: '14px',
            background: 'var(--elevated)',
            borderRadius: '6px',
            border: '1px solid var(--border-subtle)',
            overflow: 'hidden',
          }}
        >
          {rows.map((row, idx) => (
            <div key={row.label}>
              {idx > 0 && <div className="row-divider" />}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: '8px',
                  padding: '8px 10px',
                }}
              >
                <span
                  style={{
                    color: 'var(--text-tertiary)',
                    marginTop: '2px',
                    display: 'inline-flex',
                    flexShrink: 0,
                  }}
                >
                  {row.icon}
                </span>
                <span
                  style={{
                    width: '104px',
                    flexShrink: 0,
                    fontSize: '12px',
                    color: 'var(--text-secondary)',
                  }}
                >
                  {row.label}
                </span>
                <span
                  className={row.tabular ? 'tabular' : undefined}
                  style={{
                    flex: 1,
                    fontSize: '13px',
                    fontWeight: 500,
                    color: 'var(--text-primary)',
                    wordBreak: 'break-word',
                  }}
                >
                  {row.value}
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </LinearDialog>
  );
}
