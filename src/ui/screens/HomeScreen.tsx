import { useRef, useState } from 'react';
import { RefreshCw, WifiOff } from 'lucide-react';
import { hoursMinutesLeft, resolveDayTimerStatus } from '../../core/countdown';
import { fullDateRu, hhmm, dayMonthRu } from '../../core/ruDates';
import { collegeTime, dayKeyOf, dayKeyPlus, collegeMidnightMsOfDayKey } from '../../core/tz';
import type { Lesson } from '../../schedule/models';
import { useApp, useDayLessons, useRangeLessons } from '../../state/AppContext';
import { LessonDetailsDialog } from '../components/LessonDetailsDialog';
import { LessonCard } from '../components/LessonCard';
import { PageHeading } from '../components/PageHeading';
import { showsWinterDecoration, WinterDecoration } from '../components/WinterDecoration';
import { DesignIcon } from '../components/DesignIcon';
import { pulseElement, useStaggerList } from '../motion';

export function HomeScreen() {
  const {
    group,
    nowMs,
    online,
    syncRunning,
    runSync,
    openGroupPickerModal, setActiveTab, lastSync,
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
  async function handleSyncClick() {
    if (syncRunning) return;
    await runSync({ force: true });
    pulseElement(syncBtnRef.current);
  }

  const t = collegeTime(nowMs);
  const dateLabel = fullDateRu(t.weekday, t.day, t.month);

  const greeting = t.hour < 5 || t.hour >= 23 ? 'Доброй ночи!' : t.hour < 12 ? 'Доброе утро!' :
    t.hour < 18 ? 'Добрый день!' : 'Добрый вечер!';
  const status = resolveDayTimerStatus(lessons, nowMs);
  const current = !!status.currentLesson;
  const hero = status.currentLesson ?? status.nextLesson ?? later[0];
  const following = lessons.filter(l => l !== hero && l.endMs > nowMs);
  const more = following.length ? following : later.filter(l => l !== hero).slice(0, 3);
  const time = (ms: number) => {
    const date = collegeTime(ms);
    return hhmm(date.hour, date.minute);
  };
  const date = (lesson: Lesson) => {
    const d = collegeTime(lesson.startMs);
    return dayMonthRu(d.day, d.month);
  };
  const waiting = status.phase === 'onBreak';

  return <>
    <div className="screen-scroll campus-page" ref={listRef}>
      <div className="responsive-body">
        {showsWinterDecoration(t.month, t.day) && <WinterDecoration />}
        <PageHeading caption={dateLabel} title={greeting} action={
          <button ref={syncBtnRef} className="round-action" aria-label="Синхронизировать расписание"
            disabled={syncRunning} onClick={() => void handleSyncClick()}>
            {syncRunning ? <span className="spinner" /> : <RefreshCw size={19} />}
          </button>}/>
        <button type="button" className="home-group" onClick={openGroupPickerModal} aria-label={'Группа ' + group}>
          Моя группа<strong>{group}</strong><DesignIcon name="arrow" size={18}/>
        </button>
        {!online && <p role="status" className="campus-warning"><WifiOff size={15}/>Офлайн-режим · показано сохранённое расписание</p>}
        {online && lastSync.error && <p className="campus-warning">{lastSync.error}</p>}
        {loading && !hero ? <div className="spinner" /> : hero ? (
          <button className="now-card" data-anim-item type="button" onClick={() => setSelectedLesson(hero)}>
            <span className="now-line">
              <span className="now-tag">{current ? 'Сейчас' : waiting ? 'Перемена' :
                hero.dayKey !== todayKey ? date(hero) : 'Следующая'}</span>
              <span className="tabular">{time(hero.startMs)} – {time(hero.endMs)}</span>
            </span>
            <strong>{hero.subject}</strong>
            {hero.teachersText && <span className="now-sub">{hero.teachersText}</span>}
            {hero.markers.length > 0 && <span className="now-sub">{hero.markers.join(' · ')}</span>}
            <span className="now-line">
              <b>{hero.roomsText ? 'Ауд. ' + hero.roomsText : ''}</b>
              <span className="now-left">
                {current ? 'Ещё ' : 'Через '}
                {hoursMinutesLeft(nowMs, current ? hero.endMs : hero.startMs, {liveSeconds: true})}
              </span>
            </span>
            {status.progressRatio != null &&
              <span className="now-progress"><span style={{width: status.progressRatio * 100 + '%'}} /></span>}
          </button>
        ) : (
          <div className="empty-day">
            <strong>{error ? 'Не удалось загрузить расписание' :
              lessons.length ? 'Занятия на сегодня закончились' : 'На сегодня нет сохранённых пар'}</strong>
            <span>{error || 'Проверь расписание на другие дни.'}</span>
          </div>
        )}
        <div className="campus-section">
          <h2>{following.length ? 'Дальше сегодня' : more.length ? 'Ближайшие пары' : 'Расписание'}</h2>
          <button className="campus-link" onClick={() => setActiveTab('schedule')}>Всё расписание</button>
        </div>
        {more.map((l, i) => <div key={l.rowHash + '-' + i}>
          {l.dayKey !== todayKey && l.dayKey !== more[i-1]?.dayKey &&
            <div className="home-date">{date(l)}</div>}
          <LessonCard nowMs={nowMs} lesson={l} onClick={() => setSelectedLesson(l)} />
        </div>)}
      </div>
    </div>
    <LessonDetailsDialog lesson={selectedLesson} onClose={() => setSelectedLesson(null)} />
  </>;
}
