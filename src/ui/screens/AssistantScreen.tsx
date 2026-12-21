import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { ArrowUp, Copy, History, Plus, RotateCcw, Sparkles, Square, Trash2, X } from 'lucide-react';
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
function load(): Turn[][] {
  try {
    const data = JSON.parse(localStorage.getItem(key) || '[]');
    if (
      Array.isArray(data) &&
      data.length &&
      data.every(
        (c) => Array.isArray(c) && c.every((t) => typeof t?.q === 'string' && typeof t.a === 'string'),
      )
    )
      return data;
  } catch {
    /* Storage may be disabled in private mode. */
  }
  return [[]];
}

export function AssistantScreen() {
  const { group, scheduleClient } = useApp();
  const [chats, setChats] = useState(load);
  const [draft, setDraft] = useState('');
  const [history, setHistory] = useState(false);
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
  }, [chats, busy, history]);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const root = document.documentElement;
    const resize = () => root.style.setProperty('--ai-height', vv.height + 'px');
    resize();
    vv.addEventListener('resize', resize);
    return () => {
      vv.removeEventListener('resize', resize);
      root.style.removeProperty('--ai-height');
    };
  }, []);
  function select(index: number) {
    if (busy) return;
    setChats(
      index < 0
        ? [[], ...chats.filter((c) => c.length)]
        : [chats[index], ...chats.filter((c, i) => i !== index && c.length)],
    );
    setDraft('');
    setHistory(false);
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
    setBusy(true);
    setNotice('');
    follow.current = true;
    if (!retry) setDraft('');
    const previous = (retry ? chat.slice(0, -1) : chat).slice(-39);
    let turn: Turn = { q, a: '' };
    function update(data: Partial<Turn>) {
      if (current.current !== controller) return;
      turn = { ...turn, ...data };
      setChats([[...previous, turn], ...chats.slice(1)]);
    }
    signal.addEventListener('abort', () => {
      clearTimeout(timeout);
      if (current.current !== controller) return;
      update({ error: timedOut ? 'Истекло время ожидания.' : 'Ответ остановлен.' });
      current.current = null;
      setBusy(false);
    }, { once: true });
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
      if (localStorage.getItem('ai.consent.v1') !== 'yes') {
        if (
          !window.confirm(
            'Учебный вопрос и до двух последних облачных ответов с вопросами получат сервер сайта и Cloudflare или Groq. Расписание и профиль не прикрепляются. Не отправляй личные данные. Разрешить для следующих вопросов?',
          )
        )
          throw new AiError('Вопрос не отправлен.');
        localStorage.setItem('ai.consent.v1', 'yes');
      }
      const id = localStorage.getItem('ai.id') || crypto.randomUUID();
      localStorage.setItem('ai.id', id);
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
  return (
    <section className="ai-screen">
      <header className="linear-appbar">
        <div className="linear-appbar-inner">
          <h1 className="appbar-title">{history ? 'История' : 'НХТК AI'}</h1>
          <button
            disabled={busy}
            aria-label={history ? 'Закрыть' : 'История'}
            onClick={() => setHistory(!history)}
          >
            {history ? <X /> : <History />}
          </button>
          <button disabled={busy} aria-label="Новый чат" onClick={() => select(-1)}>
            <Plus />
          </button>
        </div>
      </header>
      {history ? (
        <div className="ai-scroll">
          <p>Чаты хранятся на этом устройстве</p>
          {chats.map((c, i) => (
            <div className="ai-row" key={i}>
              <button onClick={() => select(i)}>{c[0]?.q || 'Новый чат'}</button>
              <button
                aria-label="Удалить чат"
                onClick={() => {
                  const rest = chats.filter((_, j) => i !== j);
                  setChats(rest.length ? rest : [[]]);
                  setDraft('');
                }}
              >
                <Trash2 />
              </button>
            </div>
          ))}
          <button
            onClick={() => {
              localStorage.removeItem('ai.consent.v1');
              setHistory(false);
            }}
          >
            Снова спрашивать перед отправкой
          </button>
        </div>
      ) : (
        <>
          <div
            className="ai-scroll"
            ref={list}
            onScroll={(e) => {
              const el = e.currentTarget;
              follow.current = el.scrollHeight - el.scrollTop - el.clientHeight < 90;
            }}
          >
            {!chat.length && (
              <div className="ai-welcome">
                <Sparkles size={38} />
                <h2>Чем помочь?</h2>
                <p>Расписание проверю на устройстве. Учебные вопросы можно отправить в облако.</p>
                {rules.quick.map((q) => (
                  <button key={q} onClick={() => ask(q)}>
                    {q}
                    <ArrowUp size={17} />
                  </button>
                ))}
              </div>
            )}
            {chat.map((t, i) => (
              <article key={i}>
                <div className="ai-question">{t.q}</div>
                {t.cloud ? (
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
                  <span>
                    {busy && i === chat.length - 1 && !t.a
                      ? 'Думаю…'
                      : t.a
                        ? t.cloud
                          ? 'Облако'
                          : 'На устройстве'
                        : ''}
                  </span>
                  {t.a && (
                    <button aria-label="Скопировать" onClick={() => copy(t.a)}>
                      <Copy />
                    </button>
                  )}
                  {!busy && i === chat.length - 1 && (
                    <button aria-label="Повторить" onClick={() => ask(t.q, true)}>
                      <RotateCcw />
                    </button>
                  )}
                </div>
              </article>
            ))}
          </div>
          <footer>
            {notice && <div role="status">{notice}</div>}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                ask(draft);
              }}
            >
              <textarea
                rows={1}
                aria-label="Вопрос"
                placeholder="Спроси о парах или учёбе"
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
                  <Square />
                </button>
              ) : (
                <button aria-label="Отправить" disabled={!draft.trim()} type="submit">
                  <ArrowUp />
                </button>
              )}
            </form>
            <small>Не отправляй личные данные. ИИ может ошибаться.</small>
          </footer>
        </>
      )}
    </section>
  );
}
