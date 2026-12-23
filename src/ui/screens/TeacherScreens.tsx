import { useEffect, useState } from 'react';
import { ArrowLeft, ChevronLeft, ChevronRight, RefreshCw } from 'lucide-react';
import { collegeTime, collegeMidnightMsOfDayKey, dayKeyOf, dayKeyPlus, weekStartKeyOf } from '../../core/tz';
import { dayMonthRu, fullDateRu } from '../../core/ruDates';
import type { Lesson, TeacherRef } from '../../schedule/models';
import { ScheduleParser } from '../../schedule/scheduleParser';
import { appDb } from '../../storage/db';
import { useApp } from '../../state/AppContext';
import { DayLessonList } from '../components/LessonCard';
import { LessonDetailsDialog } from '../components/LessonDetailsDialog';
import { PageHeading, TeacherInitials } from '../components/PageHeading';
import { DesignIcon } from '../components/DesignIcon';
import { LinearSurface } from '../components/LinearUi';

const selectedKey = 'teachers:selected';
const searchKey = (text: string) =>
  text.toLocaleLowerCase('ru').replaceAll('ё', 'е').trim().replace(/\s+/g, ' ');
const dateOf = (key: string) => collegeTime(collegeMidnightMsOfDayKey(key));

export function TeacherFlow({ onBack }: { onBack: () => void }) {
  const { group, scheduleClient, nowMs } = useApp();
  const [teachers, setTeachers] = useState<TeacherRef[]>([]);
  const [selected, setSelected] = useState<TeacherRef | null>(null);
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [detail, setDetail] = useState<Lesson | null>(null);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [warning, setWarning] = useState('');
  const [revision, refresh] = useState(0);
  const [day, setDay] = useState(dayKeyOf(nowMs));
  const [week, setWeek] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const path = selected?.link ? new URL(selected.link).pathname : '/преподаватели.html';
    const key = 'teachers:html:' + path;
    async function load() {
      setWarning('');
      setLoading(true);
      try {
        let html: string;
        let cached = !navigator.onLine;
        try {
          const response = await scheduleClient.get(path);
          if (!response.body) throw new Error();
          html = response.body;
        } catch {
          html = await appDb.getSyncValue(key) || '';
          cached = true;
        }
        if (cancelled) return;
        if (!html) throw new Error();
        if (selected) {
          if (!/table[^>]+расписание/i.test(html)) throw new Error();
          const data = ScheduleParser.parseTeacherPage(html).sort((a,b) => a.startMs - b.startMs);
          setLessons(data);
          if (data.length) {
            const next = data.find(item => item.endMs > Date.now()) ?? data[data.length - 1];
            setDay(current => revision === 0 ? next.dayKey : current);
          }
        } else {
          const list = ScheduleParser.parseTeacherList(html);
          if (!list.length) throw new Error();
          const saved = await appDb.getSyncValue(selectedKey);
          if (cancelled) return;
          setTeachers(list);
          const restored = list.find(t => t.link === saved);
          if (restored) setSelected(restored);
        }
        if (cached) setWarning('Показаны сохранённые данные. Проверьте подключение к сети.');
        else await appDb.setSyncValue(key, html);
      } catch {
        if (!cancelled) setWarning('Не удалось загрузить данные. Нажмите «Обновить», чтобы повторить.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => { cancelled = true; };
  }, [scheduleClient, selected, revision]);

  async function choose(teacher: TeacherRef | null) {
    try { await appDb.setSyncValue(selectedKey, teacher?.link ?? ''); } catch { /* Still allow a one-time selection. */ }
    setDetail(null);
    setLessons([]);
    setSelected(teacher);
    setLoading(true);
    refresh(0);
  }

  const monday = weekStartKeyOf(collegeMidnightMsOfDayKey(day));
  const days = Array.from({ length: 7 }, (_, i) => dayKeyPlus(monday, i));
  const term = searchKey(query);
  const filtered = teachers.filter(t => searchKey(t.name).includes(term));
  const date = dateOf(day);
  const label = (key: string) => dayMonthRu(dateOf(key).day, dateOf(key).month);
  const reload = <button className="round-action" aria-label="Обновить" disabled={loading}
                  onClick={() => refresh(n => n + 1)}><RefreshCw size={19} /></button>;
  const subject = lessons.find(lesson => lesson.subject)?.subject;
  return (
    <>
      <div className="screen-scroll teacher-page">
        <div className="responsive-body">
          {(selected || !group) && <div className="picker-toolbar">
            <button className="round-action" aria-label={selected ? 'Сменить преподавателя' : 'Назад'}
              onClick={() => selected ? void choose(null) : onBack()}><ArrowLeft size={20} /></button>
            {selected && <h1>Расписание преподавателя</h1>}
            {reload}
          </div>}
          {!selected && <PageHeading caption={group ? 'Расписание НХТК' : 'Преподаватель'}
            title={group ? 'Преподаватели' : 'Найди себя'} action={group && reload} />}
          {warning && <p role="status" style={{margin: '12px var(--margin-h)'}}>{warning}</p>}
          {loading ? <div style={{ textAlign: 'center', padding: 36 }}><span className="spinner" /></div>
          : !selected ? (
            <div className="picker-list">
              <input className="picker-search" aria-label="Поиск преподавателя" placeholder="Поиск по фамилии"
                type="search" maxLength={128} value={query} onChange={e => setQuery(e.target.value)} />
              <h2>{group ? 'Все преподаватели' : 'Преподаватели'} <small>{filtered.length}</small></h2>
              <div className="teacher-grid">
                {filtered.map(t => <button key={t.link} className="teacher-choice" onClick={() => void choose(t)}>
                  <TeacherInitials name={t.name} /><span>{t.name}</span><DesignIcon name="arrow" size={22}/>
                </button>)}
              </div>
              {!filtered.length && !warning && <p style={{ textAlign: 'center' }}>Преподаватели не найдены</p>}
            </div>
          ) : (
            <>
              <div className="teacher-profile"><TeacherInitials name={selected.name} />
                <div>{selected.name}{subject && lessons.every(l=>l.subject===subject) && <small>{subject}</small>}</div>
              </div>
              <div className="teacher-tools">
                <button className="btn-text" onClick={() => setDay(dayKeyOf(nowMs))}>Сегодня</button>
                <div className="segmented-control">
                  {['День','Неделя'].map((name,i) => <button key={name} aria-pressed={week === Boolean(i)}
                    className={'segment-btn' + (week === Boolean(i) ? ' active' : '')}
                    onClick={() => setWeek(Boolean(i))}>{name}</button>)}
                </div>
              </div>
              <div className="teacher-tools">
                <button className="icon-btn" aria-label="Раньше" onClick={() => setDay(dayKeyPlus(day, week ? -7 : -1))}><ChevronLeft /></button>
                <strong>{week ? label(monday) + ' — ' + label(days[6]) : fullDateRu(date.weekday, date.day, date.month)} {date.year}</strong>
                <button className="icon-btn" aria-label="Позже" onClick={() => setDay(dayKeyPlus(day, week ? 7 : 1))}><ChevronRight /></button>
              </div>
              {!week && <div className="week-strip">
                {days.map((key,i) => <button key={key} aria-pressed={key === day} onClick={() => setDay(key)}>
                  {['ПН','ВТ','СР','ЧТ','ПТ','СБ','ВС'][i]}<strong>{dateOf(key).day}</strong>
                  <span className="lesson-dot" hidden={!lessons.some(l => l.dayKey === key)} />
                </button>)}
              </div>}
              {(week ? days : [day]).map(key => {
                const rows = lessons.filter(l => l.dayKey === key);
                const d = dateOf(key);
                return <section key={key}>
                  {week && <h2 style={{ fontSize: 15, margin: '16px var(--margin-h)' }}>{fullDateRu(d.weekday,d.day,d.month)}</h2>}
                  {rows.length ? <DayLessonList lessons={rows} nowMs={nowMs} onSelectLesson={setDetail} />
                    : !warning && <LinearSurface margin="8px var(--margin-h)" padding="18px">Занятий нет</LinearSurface>}
                </section>;
              })}
            </>
          )}
        </div>
      </div>
      <LessonDetailsDialog lesson={detail} onClose={() => setDetail(null)} />
    </>
  );
}
