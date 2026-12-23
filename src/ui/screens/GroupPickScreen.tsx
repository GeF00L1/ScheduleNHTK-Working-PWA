import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, RefreshCw } from 'lucide-react';
import { Atom } from '../components/Atom';
import { DesignIcon } from '../components/DesignIcon';
import { PageHeading } from '../components/PageHeading';
import { AppError, ParseError } from '../../core/errors';
import { ScheduleParser } from '../../schedule/scheduleParser';
import { useApp } from '../../state/AppContext';
import { appDb } from '../../storage/db';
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
  } = useApp();

  const [choosing, setChoosing] = useState(fromSettings);
  const [selected, setSelected] = useState(currentGroup);
  const [groups, setGroups] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [savingCode, setSavingCode] = useState<string | null>(null);

  const searchRef = useRef<HTMLInputElement>(null);
  const gridRef = useRef<HTMLDivElement | null>(null);

  const loadGroups = useCallback(
    async (forceRefresh = false) => {
      setLoading((prev) => prev || forceRefresh);
      setError(null);

      try {
      if (!forceRefresh) {
        const cached = await appDb.allGroups();
        if (cached.length > 0) {
          setGroups(cached);
          setLoading(false);
          // Тихое фоновое обновление списка групп
          scheduleClient
            .get(`/${encodeURIComponent('группы.html')}`)
            .then(async (res) => {
              if (res.source === 'snapshot') return;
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
        setError(msg);
      }
    },
    [scheduleClient, showToast],
  );

  useEffect(() => {
    if (choosing) void loadGroups(false);
  }, [loadGroups, choosing]);

  const filtered = [...groups]
    .filter((g) => g.toLowerCase().includes(query.toLowerCase().trim()))
    .sort((a, b) => a.localeCompare(b, 'ru'));

  useStaggerList(gridRef, `${groups.length}-${Boolean(query)}`);

  async function handleSelect(code: string) {
    if (savingCode || !code) return;
    setSavingCode(code);
    try {
      await setGroup(code);
      if (fromSettings) onClose?.();
    } catch {
      showToast('Не удалось сохранить группу. Попробуй ещё раз.');
    } finally {
      setSavingCode(null);
    }
  }

  if (!choosing) return (
    <main className="role-selection">
      <div className="role-inner">
        <div className="role-brand">
          <Atom size={157} active />
          <h1>Расписание<span>НХТК</span></h1>
        </div>
        <div className="role-actions">
          <h2>Кто ты?</h2>
          <button onClick={() => setChoosing(true)}>
            <span className="monogram" aria-hidden="true">С</span>
            <span>Студент<small>Расписание моей группы</small></span>
            <DesignIcon name="arrow" size={22} />
          </button>
          <button onClick={() => setActiveTab('teachers')}>
            <span className="monogram faculty" aria-hidden="true">П</span>
            <span>Преподаватель<small>Мои занятия и аудитории</small></span>
            <DesignIcon name="arrow" size={22} />
          </button>
        </div>
      </div>
    </main>
  );

  return <section className="picker-screen" role={fromSettings ? 'dialog' : undefined}
      aria-modal={fromSettings || undefined} aria-label="Выбор группы">
    <div className="picker-scroll">
      <div className="responsive-body">
        <div className="picker-toolbar">
          <button className="round-action" aria-label="Назад" disabled={!!savingCode}
            onClick={() => fromSettings ? onClose?.() : setChoosing(false)}><ArrowLeft size={20} /></button>
          <button className="round-action" aria-label="Обновить список" disabled={loading}
            onClick={() => void loadGroups(true)}><RefreshCw size={19} /></button>
        </div>
        <PageHeading caption="Студент" title={fromSettings ? 'Смена группы' : 'Выбери группу'} />
        <div className="picker-list" ref={gridRef}>
          <input type="search" maxLength={128} ref={searchRef} className="picker-search" aria-label="Поиск группы"
            placeholder="Поиск по номеру группы" value={query} onChange={(e) => setQuery(e.target.value)} />
          <h2>Группы</h2>
          {loading && <div role="status" className="spinner" />}
          {error && <p role="alert">{error} <button className="btn-text" onClick={() => void loadGroups(true)}>Повторить</button></p>}
          {!loading && !error && !filtered.length && <p>Ничего не найдено</p>}
          <div className="group-grid">
            {filtered.map((code) =>
              <button data-anim-item key={code} type="button" aria-pressed={selected === code} disabled={!!savingCode}
                onClick={() => { setSelected(code); searchRef.current?.blur(); }}>
                {code}{selected === code ? <span className="selection-tag">Выбрана</span> : <DesignIcon name="arrow" size={22} />}
              </button>)}
          </div>
        </div>
      </div>
    </div>
    <div className="picker-submit">
      <button disabled={!selected || !!savingCode || !groups.includes(selected)}
        onClick={() => selected && void handleSelect(selected)}>{savingCode ? 'Сохранение…' : 'Продолжить'}</button>
    </div>
  </section>;
}
