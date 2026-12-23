import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { ArrowLeft, Copy, History, RotateCcw, Square, Trash2 } from 'lucide-react';
import { DesignIcon } from '../components/DesignIcon';
import { Atom } from '../components/Atom';
import { useApp } from '../../state/AppContext';
import { appDb } from '../../storage/db';
import { ScheduleParser } from '../../schedule/scheduleParser';
import { localAnswer } from '../../ai/local';
import { AiError, cloudAnswer, type Turn } from '../../ai/cloud';
import rules from '../../ai/rules.json';
import '../../styles/ai.css';

const Markdown = lazy(() =>
  import('react-markdown').catch(() => ({
    default: ({ children }: { children?: string | null }) => <div className="ai-local">{children}</div>,
  })),
);
const key = 'nhtk.ai.chats.v1';
type View = 'welcome' | 'chat' | 'quick' | 'more' | 'history';
function load(): Turn[][] {
  try {
    const data = JSON.parse(localStorage.getItem(key) || '[]');
    if (Array.isArray(data) && data.length && data.every(Array.isArray)) {
      return data
        .slice(0, 50)
        .map((chat) =>
          chat
            .slice(-40)
            .filter(
              (t: Turn) =>
                typeof t?.q === 'string' &&
                t.q.length <= 2000 &&
                typeof t.a === 'string' &&
                t.a.length <= 24000 &&
                (t.error == null || typeof t.error === 'string') &&
                (t.cloud == null || typeof t.cloud === 'boolean'),
            ),
        );
    }
  } catch {
    /* Storage may be disabled in private mode. */
  }
  return [[]];
}

export function AssistantScreen() {
  const { group, scheduleClient } = useApp();
  const [chats, setChats] = useState(load);
  const [draft, setDraft] = useState('');
  const [view, setView] = useState<View>('welcome');
  const input = useRef<HTMLTextAreaElement>(null);
  const welcome = view === 'welcome';
  const dialogue = view === 'chat';
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const current = useRef<AbortController | null>(null);
  const list = useRef<HTMLDivElement>(null);
  const follow = useRef(true);
  const chat = chats[0];
  useEffect(
    () => () => {
      const previous = current.current;
      current.current = null;
      previous?.abort();
    },
    [],
  );
  useEffect(() => {
    if (!busy) {
      try {
        localStorage.setItem(key, JSON.stringify(chats));
      } catch {
        setNotice('Не удалось сохранить историю на устройстве.');
      }
    }
    if (follow.current && list.current) list.current.scrollTop = list.current.scrollHeight;
  }, [chats, busy, view]);
  useEffect(() => {
    if (!input.current) return;
    const field = input.current;
    field.style.height = 'auto';
    field.style.height = Math.min(field.scrollHeight, 112) + 'px';
  }, [draft, view]);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const root = document.documentElement;
    const resize = () => {
      if (vv.scale !== 1) return;
      root.style.setProperty('--ai-height', vv.height + 'px');
      root.style.setProperty('--ai-offset', vv.offsetTop + 'px');
      root.classList.toggle('ai-keyboard', window.innerHeight - vv.height > 100);
      if (follow.current && list.current) list.current.scrollTop = list.current.scrollHeight;
    };
    resize();
    vv.addEventListener('resize', resize);
    vv.addEventListener('scroll', resize);
    return () => {
      vv.removeEventListener('resize', resize);
      vv.removeEventListener('scroll', resize);
      root.classList.remove('ai-keyboard');
      root.style.removeProperty('--ai-offset');
      root.style.removeProperty('--ai-height');
    };
  }, []);
  function select(index: number) {
    if (busy) return;
    setChats(
      index < 0
        ? [[], ...chats.filter((c) => c.length).slice(0, 49)]
        : [chats[index], ...chats.filter((c, i) => i !== index && c.length)],
    );
    setDraft('');
    setView(index >= 0 && chats[index]?.length ? 'chat' : 'welcome');
    follow.current = true;
  }
  async function ask(raw: string, retry = false) {
    const q = raw.trim();
    if (!q || current.current || !group || q.length > 2000) return;
    const controller = new AbortController();
    current.current = controller;
    const signal = controller.signal;
    let timedOut = false;
    const timeout = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, 55000);
    input.current?.blur();
    setView('chat');
    setBusy(true);
    setNotice('');
    follow.current = true;
    if (!retry) setDraft('');
    const newThread = (view === 'welcome' || view === 'quick') && chat.length > 0;
    const previous = newThread ? [] : (retry ? chat.slice(0, -1) : chat).slice(-39);
    const saved = chats.slice(newThread ? 0 : 1).slice(0, 49);
    let turn: Turn = { q, a: '' };
    function update(data: Partial<Turn>) {
      if (current.current !== controller) return;
      turn = { ...turn, ...data };
      setChats([[...previous, turn], ...saved]);
    }
    signal.addEventListener(
      'abort',
      () => {
        clearTimeout(timeout);
        if (current.current !== controller) return;
        update({ error: timedOut ? 'Истекло время ожидания.' : 'Ответ остановлен.' });
        current.current = null;
        setBusy(false);
      },
      { once: true },
    );
    update({});
    try {
      const answer = await localAnswer(
        q,
        group,
        await appDb.allGroups(),
        async (code) => {
          const cached = await appDb.lessonsForGroup(code);
          if (code === group || cached.length) return cached;
          const page = await scheduleClient.get('/' + encodeURIComponent(code) + '.html', {
            allowSnapshotFallback: false,
          });
          return ScheduleParser.parseGroupPage(page.body || '');
        },
        () => appDb.recentChanges(100),
        Date.now(),
        async (name) => {
          async function page(path: string) {
            signal.throwIfAborted();
            try {
              const r = await scheduleClient.get(path, { allowSnapshotFallback: false });
              if (r.body) return r.body;
            } catch {
              /* Try the same offline cache as TeacherFlow. */
            }
            return (await appDb.getSyncValue('teachers:html:' + path)) || '';
          }
          const list = ScheduleParser.parseTeacherList(await page('/преподаватели.html'));
          const found = list.filter((t) => t.name.toLowerCase().replaceAll('ё', 'е').startsWith(name));
          if (!found.length) return null;
          if (found.length > 1) throw new AiError(rules.templates.teacher);
          return [
            found[0].name,
            ScheduleParser.parseTeacherPage(await page(new URL(found[0].link!).pathname)),
          ];
        },
      );
      if (signal.aborted) return;
      if (answer !== null) {
        update({ a: answer });
        return;
      }
      let consent = false;
      try {
        consent = localStorage.getItem('ai.consent.v1') === 'yes';
      } catch {
        /* Ask on each request. */
      }
      if (!consent) {
        if (
          !window.confirm(
            'Учебный вопрос и до двух последних облачных ответов с вопросами получат сервер сайта и Cloudflare или Groq. Расписание и профиль не прикрепляются. Не отправляй личные данные. ИИ может ошибаться. Разрешить для следующих вопросов?',
          )
        )
          throw new AiError('Вопрос не отправлен.');
        try {
          localStorage.setItem('ai.consent.v1', 'yes');
        } catch {
          /* One request only. */
        }
      }
      let id = Array.from(crypto.getRandomValues(new Uint8Array(16)), (x) =>
        x.toString(16).padStart(2, '0'),
      ).join('');
      try {
        const stored = localStorage.getItem('ai.id');
        if (stored && /^[a-f0-9-]{32,36}$/.test(stored)) id = stored;
        else localStorage.setItem('ai.id', id);
      } catch {
        /* The shared server-side IP limits still apply. */
      }
      if (signal.aborted) return;
      update({ cloud: true });
      await cloudAnswer(id, q, previous, retry, signal, (delta) => update({ a: turn.a + delta }));
    } catch (error) {
      if (!signal.aborted)
        update({
          error:
            error instanceof AiError
              ? error.message
              : 'Не удалось получить ответ. Проверь подключение и повтори.',
        });
    } finally {
      clearTimeout(timeout);
      if (current.current === controller) {
        current.current = null;
        setBusy(false);
      }
    }
  }
  async function copy(answer: string) {
    try {
      await navigator.clipboard.writeText(answer);
      setNotice('Скопировано');
    } catch {
      setNotice('Выдели текст и скопируй вручную.');
    }
  }
  function back() {
    current.current?.abort();
    setView(view === 'more' ? 'chat' : 'welcome');
    setNotice('');
    follow.current = true;
  }

  const quickRow = (label: string, onClick: () => void) => (
    <button key={label} className="ai-row" onClick={onClick}>
      {label}
      <DesignIcon name="arrow" size={22} />
    </button>
  );
  return (
    <section className="ai-screen" data-view={view} aria-label="Помощник НХТК AI">
      {!welcome && (
        <header className="ai-header">
          <button className="ai-circle" aria-label="Назад" onClick={back}>
            <ArrowLeft size={21} />
          </button>
          <div className="ai-heading">
            <h1>{view === 'history' ? 'История' : 'НХТК AI'}</h1>
            {dialogue && <span>Группа {group}</span>}
          </div>
          {dialogue && (
            <button className="ai-new" disabled={busy} onClick={() => select(-1)}>
              Новый чат
            </button>
          )}
        </header>
      )}
      {welcome ? (
        <div key="welcome" className="ai-welcome ai-scroll ai-appear">
          <div>
            <header>
              <div>
                <span>Расписание НХТК · {group}</span>
                <h1>НХТК AI</h1>
              </div>
              {chats.some((thread) => thread.length) && (
                <button className="ai-circle" aria-label="История" onClick={() => setView('history')}>
                  <History size={21} />
                </button>
              )}
            </header>
            <button className="ai-hero" aria-label="Быстрые запросы" onClick={() => setView('quick')}>
              <Atom size={140} active />
            </button>
            <h2>Чем помочь?</h2>
            <p>Нажми на атом для быстрых запросов</p>
          </div>
          <div className="ai-shortcuts">
            {[0, 1, 2, 5]
              .map((i) => rules.quick[i])
              .filter(Boolean)
              .map((q) => (
                <button key={q} onClick={() => ask(q)}>
                  <DesignIcon name="spark" size={14} />
                  {q}
                </button>
              ))}
          </div>
        </div>
      ) : view === 'history' ? (
        <div className="ai-list ai-scroll ai-appear" key="history">
          <p>Чаты хранятся на этом устройстве</p>
          {chats.map(
            (c, i) =>
              c.length > 0 && (
                <div key={i} className="ai-history-item">
                  <button onClick={() => select(i)}>{c[0].q}</button>
                  <button
                    aria-label="Удалить чат"
                    onClick={() => {
                      const rest = chats.filter((_, j) => i !== j);
                      setChats(rest.length ? rest : [[]]);
                      if (!rest.some((thread) => thread.length)) setView('welcome');
                      setDraft('');
                    }}
                  >
                    <Trash2 size={19} />
                  </button>
                </div>
              ),
          )}
          <button
            className="ai-new"
            onClick={() => {
              try {
                localStorage.removeItem('ai.consent.v1');
                setNotice('В следующий раз спрошу разрешение.');
              } catch {
                setNotice('Не удалось изменить настройку.');
              }
              setView('welcome');
            }}
          >
            Снова спрашивать перед отправкой
          </button>
        </div>
      ) : !dialogue ? (
        <div className="ai-list ai-scroll ai-appear" key="quick">
          <h2>Быстрые запросы</h2>
          {rules.quick.map((question) => quickRow(question, () => ask(question)))}
        </div>
      ) : (
        <div
          className="ai-scroll ai-dialogue ai-appear"
          key="chat"
          ref={list}
          role="log"
          aria-live="polite"
          aria-busy={busy}
          onScroll={(e) => {
            const el = e.currentTarget;
            follow.current = el.scrollHeight - el.scrollTop - el.clientHeight < 90;
          }}
        >
          {chat.map((t, i) => {
            const last = i === chat.length - 1;
            const pending = last && busy;
            return (
              <article key={i}>
                <div className="ai-question">{t.q}</div>
                <div className="ai-reply">
                  <strong className="ai-author">
                    <Atom size={28} active moving={last} busy={pending} />
                    {pending && !t.a ? 'НХТК AI думает…' : 'НХТК AI'}
                  </strong>
                  {t.cloud && !pending ? (
                    <Suspense fallback={<div className="ai-local">{t.a}</div>}>
                      <Markdown skipHtml disallowedElements={['img', 'a']} unwrapDisallowed>
                        {t.a}
                      </Markdown>
                    </Suspense>
                  ) : (
                    <div className="ai-local">{t.a}</div>
                  )}
                  {t.error && <p role="alert">{t.error}</p>}
                  <div className="ai-actions">
                    <span>{t.a ? (t.cloud ? 'Облако' : 'На устройстве') : ''}</span>
                    {t.a && (
                      <button aria-label="Скопировать" onClick={() => copy(t.a)}>
                        <Copy size={18} />
                      </button>
                    )}
                    {!busy && last && (
                      <button aria-label="Повторить" onClick={() => ask(t.q, true)}>
                        <RotateCcw size={18} />
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
      {notice && (
        <div role="status" className="ai-notice" onClick={() => setNotice('')}>
          {notice}
        </div>
      )}
      {view !== 'history' && (
        <footer>
          {dialogue && !busy && quickRow('Другой вопрос', () => setView('more'))}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              ask(draft);
            }}
          >
            <textarea
              ref={input}
              rows={1}
              aria-label="Вопрос"
              placeholder="Задай вопрос…"
              maxLength={2000}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (
                  e.key === 'Enter' &&
                  !e.shiftKey &&
                  !e.nativeEvent.isComposing &&
                  !matchMedia('(pointer: coarse)').matches
                ) {
                  e.preventDefault();
                  ask(draft);
                }
              }}
            />
            {busy ? (
              <button type="button" aria-label="Остановить" onClick={() => current.current?.abort()}>
                <Square size={18} fill="currentColor" />
              </button>
            ) : (
              <button aria-label="Отправить" disabled={!draft.trim()} type="submit">
                <DesignIcon name="send" size={22} />
              </button>
            )}
          </form>
        </footer>
      )}
    </section>
  );
}
