/**
 * Экран выбора и смены учебной группы (`GroupPickScreen`) —
 * точный перенос `lib/ui/screens/group_pick_screen.dart` с мгновенным поиском
 * и адаптивной сеткой в 1 / 2 / 3 колонки.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  GraduationCap,
  ChevronLeft,
  ChevronRight,
  Download,
  RefreshCw,
  Search,
  Users,
  WifiOff,
  X,
} from 'lucide-react';
import { AppError, ParseError } from '../../core/errors';
import { ScheduleParser } from '../../schedule/scheduleParser';
import { useApp } from '../../state/AppContext';
import { appDb } from '../../storage/db';
import { LinearBadge, LinearSurface } from '../components/LinearUi';
import { useStaggerList } from '../motion';

export function GroupPickScreen({
  fromSettings = false,
  onClose,
}: {
  fromSettings?: boolean;
  onClose?: () => void;
}) {
  const {
    group: currentGroup,
    setGroup,
    scheduleClient,
    showToast,
    setActiveTab,
    pwaStatus,
  } = useApp();

  const [groups, setGroups] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [savingCode, setSavingCode] = useState<string | null>(null);

  const gridRef = useRef<HTMLDivElement | null>(null);

  const loadGroups = useCallback(
    async (forceRefresh = false) => {
      setLoading((prev) => prev || forceRefresh);
      setError(null);

      if (!forceRefresh) {
        const cached = await appDb.allGroups();
        if (cached.length > 0) {
          setGroups(cached);
          setLoading(false);
          // Тихое фоновое обновление списка групп
          scheduleClient
            .get(`/${encodeURIComponent('группы.html')}`)
            .then(async (res) => {
              const codes = ScheduleParser.parseGroupList(res.body ?? '');
              if (codes.length > 0) {
                await appDb.replaceGroups(codes);
                setGroups(codes);
              }
            })
            .catch(() => {});
          return;
        }
      }

      try {
        const res = await scheduleClient.get(
          `/${encodeURIComponent('группы.html')}`,
        );
        const codes = ScheduleParser.parseGroupList(res.body ?? '');
        if (codes.length === 0) throw new ParseError();
        await appDb.replaceGroups(codes);
        setGroups(codes);
        setLoading(false);
      } catch (err) {
        const msg =
          err instanceof AppError
            ? err.userMessage
            : 'Не удалось получить список групп. Попробуйте ещё раз.';
        setLoading(false);
        setGroups((existing) => {
          if (existing.length > 0) {
            showToast(msg);
          } else {
            setError(msg);
          }
          return existing;
        });
      }
    },
    [scheduleClient, showToast],
  );

  useEffect(() => {
    void loadGroups(false);
  }, [loadGroups]);

  const filtered = [...groups]
    .filter((g) => g.toLowerCase().includes(query.toLowerCase().trim()))
    .sort((a, b) => a.localeCompare(b, 'ru'));

  useStaggerList(gridRef, `${groups.length}-${Boolean(query)}`);

  async function handleSelect(code: string) {
    if (savingCode) return;
    setSavingCode(code);
    await setGroup(code);
    setSavingCode(null);
    if (fromSettings) {
      onClose?.();
    }
  }

  return (
    <div
      style={{
        position: fromSettings ? 'fixed' : 'relative',
        inset: fromSettings ? 0 : undefined,
        zIndex: fromSettings ? 80 : undefined,
        height: '100dvh',
        display: 'flex',
        flexDirection: 'column',
        background: 'var(--bg)',
      }}
    >
      <header className="linear-appbar">
        <div className="linear-appbar-inner wide">
          {fromSettings && (
            <button
              type="button"
              className="icon-btn"
              title="Назад"
              aria-label="Назад"
              onClick={onClose}
            >
              <ChevronLeft size={17} />
            </button>
          )}
          <h1 className="appbar-title">
            {fromSettings ? 'Смена группы' : 'Выбор группы'}
          </h1>
          {!fromSettings && (
            <button type="button" className="icon-btn" aria-label="Педагоги"
              onClick={() => setActiveTab('teachers')}>
              <GraduationCap size={20} />
            </button>
          )}
          <button
            type="button"
            className="icon-btn"
            title="Обновить список"
            aria-label="Обновить список"
            disabled={loading}
            onClick={() => void loadGroups(true)}
          >
            {loading ? (
              <span className="spinner" style={{ width: '15px', height: '15px' }} />
            ) : (
              <RefreshCw size={15.5} />
            )}
          </button>
        </div>
      </header>

      <div className="screen-scroll" style={{ paddingTop: 0 }}>
        <div className="responsive-body wide">
          {loading && groups.length === 0 ? (
            <div
              style={{
                padding: '64px 24px',
                display: 'flex',
                justifyContent: 'center',
              }}
            >
              <span className="spinner" />
            </div>
          ) : error && groups.length === 0 ? (
            <div
              style={{
                padding: '48px 24px',
                display: 'flex',
                justifyContent: 'center',
              }}
            >
              <div style={{ maxWidth: '340px', width: '100%' }}>
                <LinearSurface padding="20px">
                  <div style={{ textAlign: 'center' }}>
                    <WifiOff
                      size={22}
                      style={{ color: 'var(--text-secondary)', marginBottom: '8px' }}
                    />
                    <div style={{ fontSize: '13px' }}>{error}</div>
                    <div style={{ marginTop: '14px' }}>
                      <button
                        type="button"
                        className="btn-filled"
                        onClick={() => void loadGroups(true)}
                      >
                        <RefreshCw size={14} />
                        <span>Повторить</span>
                      </button>
                    </div>
                  </div>
                </LinearSurface>
              </div>
            </div>
          ) : (
            <>
              {!fromSettings && (
                <div
                  style={{
                    padding: '12px var(--margin-h, 16px) 0',
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '8px',
                  }}
                >
                  <span style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
                    Выберите учебную группу — расписание синхронизируется
                    автоматически и сохраняется для работы без интернета.
                  </span>
                  {!pwaStatus.isStandalone && (
                    <button
                      type="button"
                      className="btn-text"
                      onClick={() => {
                        if (groups.length > 0 && !currentGroup) {
                          // Позволяем открыть инструкцию установки сразу после выбора
                        }
                        setActiveTab('install');
                      }}
                      style={{ display: currentGroup ? 'inline-flex' : 'none' }}
                    >
                      <Download size={13} />
                      <span>Как установить</span>
                    </button>
                  )}
                </div>
              )}

              <div style={{ padding: '10px var(--margin-h, 16px) 6px' }}>
                <div className="search-field-wrap">
                  <span className="search-field-icon">
                    <Search size={15} />
                  </span>
                  <input
                    type="search"
                    className="search-input tabular"
                    placeholder="Поиск по номеру группы…"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    aria-label="Поиск по номеру группы"
                  />
                  {query && (
                    <button
                      type="button"
                      className="icon-btn"
                      style={{
                        position: 'absolute',
                        right: '3px',
                        width: '28px',
                        height: '28px',
                      }}
                      aria-label="Очистить поиск"
                      onClick={() => setQuery('')}
                    >
                      <X size={13} />
                    </button>
                  )}
                </div>
              </div>

              <div
                style={{
                  padding: '0 calc(var(--margin-h, 16px) + 2px) 6px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                }}
              >
                <span style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>
                  Группы
                </span>
                <LinearBadge label={String(filtered.length)} tabularFigures />
              </div>

              <div
                ref={gridRef}
                className="group-grid"
                style={{ padding: '4px var(--margin-h, 16px) 24px' }}
              >
                {filtered.map((code) => {
                  const selected = code === currentGroup;
                  const saving = savingCode === code;
                  return (
                    <LinearSurface
                      key={code}
                      padding="9px 12px"
                      elevated={selected}
                      borderColor={selected ? 'var(--accent-border)' : undefined}
                      onClick={savingCode ? undefined : () => void handleSelect(code)}
                      animItem
                    >
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '9px',
                        }}
                      >
                        <Users
                          size={14}
                          style={{
                            color: selected
                              ? 'var(--accent)'
                              : 'var(--text-tertiary)',
                            flexShrink: 0,
                          }}
                        />
                        <span
                          className="tabular"
                          style={{
                            flex: 1,
                            minWidth: 0,
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                            fontSize: '13px',
                            fontWeight: selected ? 600 : 500,
                            color: 'var(--text-primary)',
                          }}
                        >
                          {code}
                        </span>
                        {saving ? (
                          <span
                            className="spinner"
                            style={{ width: '14px', height: '14px' }}
                          />
                        ) : selected ? (
                          <Check size={14} style={{ color: 'var(--accent)' }} />
                        ) : (
                          <ChevronRight
                            size={14}
                            style={{ color: 'var(--text-tertiary)' }}
                          />
                        )}
                      </div>
                    </LinearSurface>
                  );
                })}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
