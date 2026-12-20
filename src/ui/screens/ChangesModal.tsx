/**
 * Экран истории изменений расписания (`ChangesScreen`) —
 * точный перенос `lib/ui/screens/changes_screen.dart`.
 */

import { useRef, type ReactNode } from 'react';
import {
  BookOpen,
  ChevronLeft,
  CirclePlus,
  CircleX,
  Clock,
  DoorOpen,
  Radar,
  User,
} from 'lucide-react';
import { collegeTime } from '../../core/tz';
import { changeKindTitle, type ChangeKind } from '../../schedule/models';
import { useApp } from '../../state/AppContext';
import { LinearSurface } from '../components/LinearUi';
import { useStaggerList } from '../motion';

function iconForKind(kind: ChangeKind, color: string): ReactNode {
  const props = { size: 15, style: { color, flexShrink: 0 } };
  switch (kind) {
    case 'roomChanged':
      return <DoorOpen {...props} />;
    case 'timeChanged':
      return <Clock {...props} />;
    case 'subjectChanged':
      return <BookOpen {...props} />;
    case 'teachersChanged':
      return <User {...props} />;
    case 'added':
      return <CirclePlus {...props} />;
    case 'removed':
      return <CircleX {...props} />;
  }
}

function colorForKind(kind: ChangeKind): string {
  switch (kind) {
    case 'roomChanged':
    case 'timeChanged':
      return 'var(--status-warning)';
    case 'subjectChanged':
    case 'teachersChanged':
      return 'var(--accent)';
    case 'added':
      return 'var(--status-live)';
    case 'removed':
      return 'var(--status-danger)';
  }
}

export function ChangesModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose?: () => void;
}) {
  const { recentChanges } = useApp();
  const listRef = useRef<HTMLDivElement | null>(null);

  useStaggerList(listRef, `${open}-${recentChanges.length}`);

  if (!open) return null;

  const two = (v: number) => String(v).padStart(2, '0');

  return (
    <div
      style={{
        position: onClose ? 'fixed' : 'relative',
        inset: 0,
        zIndex: 85,
        height: onClose ? '100dvh' : '100%',
        minHeight: 0,
        display: 'flex',
        flexDirection: 'column',
        background: 'var(--bg)',
      }}
    >
      <header className="linear-appbar">
        <div className="linear-appbar-inner">
          {onClose && <button
            type="button"
            className="icon-btn"
            title="Назад"
            aria-label="Назад"
            onClick={onClose}
          >
            <ChevronLeft size={17} />
          </button>}
          <h1 className="appbar-title">История изменений</h1>
        </div>
      </header>

      <div className="screen-scroll" ref={listRef}>
        <div className="responsive-body">
          {recentChanges.length === 0 ? (
            <div
              style={{
                padding: '36px 24px',
                display: 'flex',
                justifyContent: 'center',
              }}
            >
              <div style={{ maxWidth: '360px', width: '100%' }}>
                <LinearSurface padding="24px 20px">
                  <div style={{ textAlign: 'center' }}>
                    <Radar
                      size={22}
                      style={{ color: 'var(--text-secondary)', marginBottom: '8px' }}
                    />
                    <div style={{ fontSize: '13px', fontWeight: 600 }}>
                      Изменений пока не было
                    </div>
                    <div
                      style={{
                        fontSize: '12px',
                        color: 'var(--text-secondary)',
                        marginTop: '4px',
                      }}
                    >
                      Здесь фиксируются смены аудитории, времени, преподавателя,
                      отмены и новые пары.
                    </div>
                  </div>
                </LinearSurface>
              </div>
            </div>
          ) : (
            <div
              style={{
                padding: '2px var(--margin-h, 16px) 24px',
                display: 'flex',
                flexDirection: 'column',
                gap: '6px',
              }}
            >
              {recentChanges.map((c, idx) => {
                const t = collegeTime(c.lessonStartMs);
                const color = colorForKind(c.kind);
                const stamp = `${two(t.day)}.${two(t.month)}.${t.year} ${two(t.hour)}:${two(t.minute)}`;

                return (
                  <LinearSurface
                    key={`${c.detectedMs}-${c.lessonStartMs}-${idx}`}
                    padding="12px"
                    leftStripeColor={color}
                    animItem
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'flex-start',
                        gap: '10px',
                      }}
                    >
                      <span style={{ marginTop: '1px', display: 'inline-flex' }}>
                        {iconForKind(c.kind, color)}
                      </span>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '8px',
                          }}
                        >
                          <span
                            style={{
                              flex: 1,
                              fontSize: '13px',
                              fontWeight: 600,
                              color: 'var(--text-primary)',
                            }}
                          >
                            {changeKindTitle(c.kind)}
                          </span>
                          <span
                            className="tabular"
                            style={{
                              fontSize: '11px',
                              color: 'var(--text-tertiary)',
                              flexShrink: 0,
                            }}
                          >
                            {stamp}
                          </span>
                        </div>

                        {c.oldText && (
                          <div
                            style={{
                              marginTop: '4px',
                              fontSize: '12px',
                              color: 'var(--text-secondary)',
                            }}
                          >
                            Было: {c.oldText}
                          </div>
                        )}
                        {c.newText && (
                          <div
                            style={{
                              marginTop: '2px',
                              fontSize: '12px',
                              color: 'var(--text-primary)',
                            }}
                          >
                            Стало: {c.newText}
                          </div>
                        )}
                      </div>
                    </div>
                  </LinearSurface>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
