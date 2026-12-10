/**
 * Раздел «Как установить приложение» (`InstallTutorialScreen`):
 *  - автоопределение состояния установки (Standalone / `beforeinstallprompt` / ручная установка);
 *  - кнопка «Установить приложение» или сообщение об уже установленном приложении;
 *  - удобные переключатели «Android / iPhone / Компьютер»;
 *  - пошаговые карточки с наглядными схемами каждого шага + живой интерактивный макет устройства,
 *    анимированный через Anime.js (`https://github.com/juliangarnier/anime`).
 */

import { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  ChevronRight,
  Download,
  Info,
  Monitor,
  Play,
  Share,
  Smartphone,
  Sparkles,
  WifiOff,
  Zap,
} from 'lucide-react';
import { animate, createSpring, remove } from 'animejs';
import { pwaController, type DevicePlatform } from '../../pwa/pwaController';
import { useApp } from '../../state/AppContext';
import {
  LinearBadge,
  LinearSegmentedControl,
  LinearSurface,
} from '../components/LinearUi';
import { prefersReducedMotion, useStaggerList } from '../motion';

interface TutorialStepSpec {
  step: number;
  title: string;
  description: string;
  hint: string;
  visualKind:
    | 'android-open'
    | 'android-menu'
    | 'android-select'
    | 'android-confirm'
    | 'android-home'
    | 'ios-open'
    | 'ios-share'
    | 'ios-add-home'
    | 'ios-confirm'
    | 'desktop-open'
    | 'desktop-omnibox'
    | 'desktop-confirm'
    | 'desktop-window';
}

const ANDROID_STEPS: readonly TutorialStepSpec[] = [
  {
    step: 1,
    title: 'Откройте сайт в Google Chrome',
    description:
      'Запустите браузер Google Chrome на смартфоне Android и откройте страницу расписания НХТК.',
    hint: 'В Chrome поддерживается полноценная системная установка WebAPK без адресной строки.',
    visualKind: 'android-open',
  },
  {
    step: 2,
    title: 'Нажмите на меню браузера (три точки)',
    description:
      'Коснитесь значка «⋮» в правом верхнем углу экрана рядом с адресной строкой.',
    hint: 'Откроется системное меню действий страницы.',
    visualKind: 'android-menu',
  },
  {
    step: 3,
    title: 'Выберите «Установить приложение» или «Добавить на главный экран»',
    description:
      'Найдите в списке пункт со значком скачивания/телефона и нажмите на него.',
    hint: 'В разных версиях Android пункт может называться «Установить приложение» или «Добавить на гл. экран».',
    visualKind: 'android-select',
  },
  {
    step: 4,
    title: 'Подтвердите установку',
    description:
      'В появившемся системном окне нажмите кнопку «Установить».',
    hint: 'Установка занимает 2–3 секунды и не требует скачивания большого APK-файла.',
    visualKind: 'android-confirm',
  },
  {
    step: 5,
    title: 'Найдите иконку приложения на рабочем столе',
    description:
      'Готово! Иконка «Расписание НХТК» появится на главном экране и в списке всех приложений.',
    hint: 'Приложение открывается во весь экран и работает даже без интернета.',
    visualKind: 'android-home',
  },
];

const IOS_STEPS: readonly TutorialStepSpec[] = [
  {
    step: 1,
    title: 'Откройте сайт в Safari',
    description:
      'На iPhone или iPad откройте эту страницу именно в стандартном браузере Safari.',
    hint: 'На iOS установка веб-приложений на экран «Домой» встроена непосредственно в Safari.',
    visualKind: 'ios-open',
  },
  {
    step: 2,
    title: 'Нажмите кнопку «Поделиться»',
    description:
      'Коснитесь значка квадрата со стрелкой вверх на нижней (или верхней) панели Safari.',
    hint: 'Кнопка расположена по центру нижней панели браузера iPhone.',
    visualKind: 'ios-share',
  },
  {
    step: 3,
    title: 'Выберите «На экран Домой»',
    description:
      'Прокрутите открывшееся меню немного вниз и нажмите «На экран „Домой“» (со значком «+»).',
    hint: 'Если пункта не видно сразу — смахните список действий вверх.',
    visualKind: 'ios-add-home',
  },
  {
    step: 4,
    title: 'Подтвердите добавление',
    description:
      'Проверьте название «Расписание НХТК» и нажмите «Добавить» в правом верхнем углу.',
    hint: 'На экране «Домой» появится собственная иконка, запускающая приложение без панели Safari.',
    visualKind: 'ios-confirm',
  },
];

const DESKTOP_STEPS: readonly TutorialStepSpec[] = [
  {
    step: 1,
    title: 'Откройте сайт в поддерживаемом браузере',
    description:
      'Перейдите на сайт в Google Chrome, Microsoft Edge, Яндекс Браузере или Brave на Windows, macOS или Linux.',
    hint: 'Все современные браузеры на базе Chromium поддерживают установку PWA в один клик.',
    visualKind: 'desktop-open',
  },
  {
    step: 2,
    title: 'Найдите кнопку установки в адресной строке или меню браузера',
    description:
      'Обратите внимание на значок монитора со стрелкой справа в адресной строке (либо откройте меню браузера «⋮»).',
    hint: 'При наведении курсора появится подсказка «Установить приложение „Расписание НХТК“».',
    visualKind: 'desktop-omnibox',
  },
  {
    step: 3,
    title: 'Нажмите «Установить»',
    description:
      'Подтвердите действие во всплывающем окне браузера нажатием кнопки «Установить».',
    hint: 'Браузер создаст ярлык на рабочем столе, в меню «Пуск» или в панели Dock на macOS.',
    visualKind: 'desktop-confirm',
  },
  {
    step: 4,
    title: 'Запустите приложение отдельно от вкладки браузера',
    description:
      'Приложение сразу откроется в собственном компактном окне без вкладок и лишних панелей браузера.',
    hint: 'Его можно закрепить на панели задач и использовать даже при отключении интернета.',
    visualKind: 'desktop-window',
  },
];

export function InstallTutorialScreen() {
  const { pwaStatus, showToast } = useApp();

  const [platform, setPlatform] = useState<DevicePlatform>(
    () => pwaStatus.detectedPlatform,
  );
  const [activeStepIdx, setActiveStepIdx] = useState(0);
  const [autoPlaying, setAutoPlaying] = useState(false);

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const steps =
    platform === 'android'
      ? ANDROID_STEPS
      : platform === 'ios'
        ? IOS_STEPS
        : DESKTOP_STEPS;

  useEffect(() => {
    setActiveStepIdx(0);
  }, [platform]);

  useEffect(() => {
    if (!autoPlaying) return;
    const id = setInterval(() => {
      setActiveStepIdx((prev) => (prev + 1) % steps.length);
    }, 2600);
    return () => clearInterval(id);
  }, [autoPlaying, steps.length]);

  useStaggerList(scrollRef, platform);

  const currentStep = steps[Math.min(activeStepIdx, steps.length - 1)];

  async function handleDirectInstall() {
    const outcome = await pwaController.promptInstall();
    if (outcome === 'accepted') {
      showToast('Приложение успешно добавлено на устройство!');
    } else if (outcome === 'unavailable') {
      showToast('Следуйте пошаговой инструкции ниже для вашего браузера.');
    }
  }

  return (
    <>
      <header className="linear-appbar">
        <div className="linear-appbar-inner wide">
          <h1 className="appbar-title">Как установить приложение</h1>
          <LinearBadge
            label="PWA · Офлайн"
            dotColor="var(--status-live)"
            foregroundColor="var(--text-primary)"
          />
        </div>
      </header>

      <div className="screen-scroll" ref={scrollRef}>
        <div className="responsive-body wide">
          {/* Карточка статуса установки / прямой кнопки «Установить приложение» */}
          <LinearSurface
            margin="4px var(--margin-h, 16px) 10px"
            padding="14px"
            borderColor={
              pwaStatus.isStandalone || pwaStatus.installedJustNow
                ? 'var(--status-live-border)'
                : pwaStatus.canPromptInstall
                  ? 'var(--accent-border)'
                  : undefined
            }
            leftStripeColor={
              pwaStatus.isStandalone || pwaStatus.installedJustNow
                ? 'var(--status-live)'
                : 'var(--accent)'
            }
            animItem
          >
            {pwaStatus.isStandalone || pwaStatus.installedJustNow ? (
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: '10px' }}>
                <CheckCircle2
                  size={19}
                  style={{
                    color: 'var(--status-live)',
                    flexShrink: 0,
                    marginTop: '1px',
                  }}
                />
                <div style={{ flex: 1 }}>
                  <div
                    style={{
                      fontSize: '14px',
                      fontWeight: 600,
                      color: 'var(--text-primary)',
                    }}
                  >
                    Приложение уже установлено на вашем устройстве
                  </div>
                  <div
                    style={{
                      fontSize: '12.5px',
                      color: 'var(--text-secondary)',
                      marginTop: '3px',
                    }}
                  >
                    Вы используете «Расписание НХТК» в автономном режиме (Standalone)
                    без браузерной панели. Все нужные файлы и расписание вашей группы
                    автоматически кешируются для работы без интернета.
                  </div>
                </div>
              </div>
            ) : pwaStatus.canPromptInstall ? (
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '12px',
                }}
              >
                <div style={{ flex: '1 1 240px', minWidth: 0 }}>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '7px',
                      fontSize: '14px',
                      fontWeight: 600,
                      color: 'var(--text-primary)',
                    }}
                  >
                    <Sparkles size={15} style={{ color: 'var(--accent)' }} />
                    <span>Быстрая установка в один клик</span>
                  </div>
                  <div
                    style={{
                      fontSize: '12.5px',
                      color: 'var(--text-secondary)',
                      marginTop: '3px',
                    }}
                  >
                    Ваш браузер поддерживает мгновенную установку «Расписания НХТК»
                    на главный экран с собственной иконкой и офлайн-режимом.
                  </div>
                </div>
                <button
                  type="button"
                  className="btn-filled"
                  onClick={() => void handleDirectInstall()}
                >
                  <Download size={15} />
                  <span>Установить приложение</span>
                </button>
              </div>
            ) : (
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: '10px' }}>
                <Info
                  size={17}
                  style={{
                    color: 'var(--accent)',
                    flexShrink: 0,
                    marginTop: '2px',
                  }}
                />
                <div style={{ flex: 1 }}>
                  <div
                    style={{
                      fontSize: '13.5px',
                      fontWeight: 600,
                      color: 'var(--text-primary)',
                    }}
                  >
                    {platform === 'ios'
                      ? 'Установка через меню «Поделиться» в Safari'
                      : 'Установка через меню вашего браузера'}
                  </div>
                  <div
                    style={{
                      fontSize: '12px',
                      color: 'var(--text-secondary)',
                      marginTop: '3px',
                    }}
                  >
                    {platform === 'ios'
                      ? 'На iPhone и iPad браузер не показывает автоматическую кнопку установки — добавьте приложение за 15 секунд через кнопку «Поделиться → На экран Домой» по шагам ниже.'
                      : 'В текущем браузере автоматическое окно установки скрыто или не поддерживается. Воспользуйтесь пошаговой инструкцией ниже (в Chrome / Edge / Safari установка занимает пару нажатий).'}
                  </div>
                </div>
              </div>
            )}

            {/* Преимущества установленного PWA */}
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                gap: '6px',
                marginTop: '12px',
                paddingTop: '10px',
                borderTop: '1px solid var(--divider)',
              }}
            >
              <LinearBadge
                icon={<Smartphone size={11.5} />}
                label="Иконка на главном экране"
              />
              <LinearBadge
                icon={<Zap size={11.5} />}
                label="Без адресной строки браузера"
              />
              <LinearBadge
                icon={<WifiOff size={11.5} />}
                label="Работает без интернета"
              />
            </div>
          </LinearSurface>

          {/* Панель выбора платформы: Android / iPhone / Компьютер */}
          <div
            style={{
              padding: '4px var(--margin-h, 16px) 10px',
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '8px',
            }}
          >
            <LinearSegmentedControl<DevicePlatform>
              ariaLabel="Выберите ваше устройство"
              selected={platform}
              onChange={(p) => {
                setAutoPlaying(false);
                setPlatform(p);
              }}
              segments={[
                {
                  value: 'android',
                  label: 'Android',
                  icon: <Smartphone size={13.5} />,
                },
                {
                  value: 'ios',
                  label: 'iPhone',
                  icon: <Share size={13.5} />,
                },
                {
                  value: 'desktop',
                  label: 'Компьютер',
                  icon: <Monitor size={13.5} />,
                },
              ]}
            />

            <button
              type="button"
              className="btn-outlined"
              onClick={() => setAutoPlaying((v) => !v)}
            >
              <Play size={12.5} style={{ color: autoPlaying ? 'var(--accent)' : undefined }} />
              <span>{autoPlaying ? 'Пауза демонстрации' : 'Показать шаги в движении'}</span>
            </button>
          </div>

          {/* Двухколоночный адаптивный блок: пошаговые карточки + живая иллюстрация Anime.js */}
          <div
            className="tutorial-layout"
            style={{ padding: '0 var(--margin-h, 16px) 16px' }}
          >
            {/* Список шагов с мини-схемой каждого шага */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {steps.map((s, idx) => {
                const isSelected = idx === activeStepIdx;
                return (
                  <LinearSurface
                    key={`${platform}-${s.step}`}
                    padding="12px"
                    elevated={isSelected}
                    borderColor={isSelected ? 'var(--accent-border)' : undefined}
                    leftStripeColor={isSelected ? 'var(--accent)' : undefined}
                    onClick={() => {
                      setAutoPlaying(false);
                      setActiveStepIdx(idx);
                    }}
                    animItem
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'flex-start',
                        gap: '12px',
                      }}
                    >
                      {/* Номер шага */}
                      <div
                        className="tabular"
                        style={{
                          width: '24px',
                          height: '24px',
                          borderRadius: '6px',
                          background: isSelected
                            ? 'var(--accent)'
                            : 'var(--elevated)',
                          border: `1px solid ${
                            isSelected ? 'var(--accent)' : 'var(--border-strong)'
                          }`,
                          color: isSelected ? '#F7F8F8' : 'var(--text-secondary)',
                          fontSize: '12px',
                          fontWeight: 600,
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          flexShrink: 0,
                          marginTop: '1px',
                        }}
                      >
                        {s.step}
                      </div>

                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: '8px',
                          }}
                        >
                          <span
                            style={{
                              fontSize: '13.5px',
                              fontWeight: 600,
                              color: 'var(--text-primary)',
                            }}
                          >
                            {s.title}
                          </span>
                          <ChevronRight
                            size={14}
                            style={{
                              color: isSelected
                                ? 'var(--accent)'
                                : 'var(--text-tertiary)',
                              flexShrink: 0,
                            }}
                          />
                        </div>

                        <div
                          style={{
                            fontSize: '12.5px',
                            color: 'var(--text-secondary)',
                            marginTop: '4px',
                            lineHeight: 1.42,
                          }}
                        >
                          {s.description}
                        </div>

                        {/* Наглядная мини-иллюстрация конкретного шага */}
                        <StepMiniIllustration kind={s.visualKind} active={isSelected} />

                        <div
                          style={{
                            marginTop: '7px',
                            fontSize: '11.5px',
                            color: 'var(--text-tertiary)',
                          }}
                        >
                          {s.hint}
                        </div>
                      </div>
                    </div>
                  </LinearSurface>
                );
              })}
            </div>

            {/* Живой интерактивный макет смартфона/компьютера с анимацией Anime.js */}
            <div className="mockup-sticky">
              <AnimatedDevicePreview
                platform={platform}
                step={currentStep}
                totalSteps={steps.length}
                onPrev={() =>
                  setActiveStepIdx((i) => (i - 1 + steps.length) % steps.length)
                }
                onNext={() => setActiveStepIdx((i) => (i + 1) % steps.length)}
              />
            </div>
          </div>
        </div>
      </div>
    </>
  );
}

/** Компактная наглядная визуальная схема внутри каждой карточки шага. */
function StepMiniIllustration({
  kind,
  active,
}: {
  kind: TutorialStepSpec['visualKind'];
  active: boolean;
}) {
  const accent = active ? 'var(--accent)' : 'var(--border-strong)';

  return (
    <div
      style={{
        marginTop: '9px',
        padding: '8px 10px',
        borderRadius: '6px',
        background: 'var(--bg)',
        border: `1px solid ${active ? 'var(--border-strong)' : 'var(--border-subtle)'}`,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '8px',
        fontSize: '11.5px',
      }}
    >
      {kind === 'android-open' && (
        <>
          <span
            className="tabular"
            style={{
              padding: '3px 8px',
              borderRadius: '12px',
              background: 'var(--elevated)',
              border: '1px solid var(--border-subtle)',
              color: 'var(--text-secondary)',
              flex: 1,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            https://расписание.нхтк.рф
          </span>
          <span style={{ color: 'var(--status-live)', fontWeight: 600 }}>Chrome</span>
        </>
      )}

      {kind === 'android-menu' && (
        <>
          <span style={{ color: 'var(--text-secondary)' }}>Верхняя панель Chrome</span>
          <span
            style={{
              padding: '2px 8px',
              borderRadius: '5px',
              background: 'var(--accent-subtle)',
              border: `1px solid ${accent}`,
              color: 'var(--text-primary)',
              fontWeight: 700,
              letterSpacing: '1px',
            }}
          >
            ⋮
          </span>
        </>
      )}

      {kind === 'android-select' && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '7px',
            width: '100%',
            color: 'var(--text-primary)',
            fontWeight: 500,
          }}
        >
          <Download size={13} style={{ color: 'var(--accent)', flexShrink: 0 }} />
          <span>Установить приложение</span>
        </div>
      )}

      {kind === 'android-confirm' && (
        <>
          <span style={{ color: 'var(--text-secondary)' }}>Расписание НХТК</span>
          <span
            style={{
              padding: '2px 9px',
              borderRadius: '5px',
              background: 'var(--accent)',
              color: '#F7F8F8',
              fontWeight: 600,
            }}
          >
            Установить
          </span>
        </>
      )}

      {kind === 'android-home' && (
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <img
            src="./icons/icon-192.png"
            alt="Иконка Расписание НХТК"
            width={20}
            height={20}
            style={{ borderRadius: '5px' }}
          />
          <span style={{ color: 'var(--text-primary)', fontWeight: 500 }}>
            Расписание НХТК — на главном экране
          </span>
        </div>
      )}

      {kind === 'ios-open' && (
        <>
          <span style={{ color: 'var(--text-secondary)' }}>Браузер iPhone / iPad</span>
          <span style={{ color: 'var(--accent)', fontWeight: 600 }}>Safari</span>
        </>
      )}

      {kind === 'ios-share' && (
        <>
          <span style={{ color: 'var(--text-secondary)' }}>Нижняя панель Safari</span>
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '5px',
              padding: '2px 8px',
              borderRadius: '5px',
              background: 'var(--accent-subtle)',
              border: `1px solid ${accent}`,
              color: 'var(--text-primary)',
              fontWeight: 600,
            }}
          >
            <Share size={12} style={{ color: 'var(--accent)' }} />
            <span>Поделиться</span>
          </span>
        </>
      )}

      {kind === 'ios-add-home' && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            width: '100%',
          }}
        >
          <span style={{ color: 'var(--text-primary)', fontWeight: 500 }}>
            На экран «Домой»
          </span>
          <span
            style={{
              width: '18px',
              height: '18px',
              borderRadius: '4px',
              border: '1px solid var(--border-strong)',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: 'var(--accent)',
              fontWeight: 700,
            }}
          >
            +
          </span>
        </div>
      )}

      {kind === 'ios-confirm' && (
        <>
          <span style={{ color: 'var(--text-secondary)' }}>На экран «Домой»</span>
          <span style={{ color: 'var(--accent)', fontWeight: 600 }}>Добавить</span>
        </>
      )}

      {kind === 'desktop-open' && (
        <>
          <span style={{ color: 'var(--text-secondary)' }}>
            Chrome · Edge · Яндекс · Brave
          </span>
          <span style={{ color: 'var(--status-live)', fontWeight: 600 }}>HTTPS</span>
        </>
      )}

      {kind === 'desktop-omnibox' && (
        <>
          <span style={{ color: 'var(--text-secondary)' }}>Правый край адресной строки</span>
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px',
              padding: '2px 7px',
              borderRadius: '5px',
              background: 'var(--accent-subtle)',
              border: `1px solid ${accent}`,
              color: 'var(--text-primary)',
              fontWeight: 600,
            }}
          >
            <Download size={12} style={{ color: 'var(--accent)' }} />
            <span>Установить</span>
          </span>
        </>
      )}

      {kind === 'desktop-confirm' && (
        <>
          <span style={{ color: 'var(--text-secondary)' }}>Установить приложение?</span>
          <span
            style={{
              padding: '2px 9px',
              borderRadius: '5px',
              background: 'var(--accent)',
              color: '#F7F8F8',
              fontWeight: 600,
            }}
          >
            Установить
          </span>
        </>
      )}

      {kind === 'desktop-window' && (
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <img
            src="./icons/icon-192.png"
            alt="Иконка Расписание НХТК"
            width={18}
            height={18}
            style={{ borderRadius: '4px' }}
          />
          <span style={{ color: 'var(--text-primary)', fontWeight: 500 }}>
            Отдельное окно без вкладок браузера
          </span>
        </div>
      )}
    </div>
  );
}

/**
 * Интерактивный анимированный макет смартфона / ПК на базе Anime.js v5 (`juliangarnier/anime`):
 * показывает каждый шаг установки с анимированным курсором касания, выезжающими меню и иконкой на экране.
 */
function AnimatedDevicePreview({
  platform,
  step,
  totalSteps,
  onPrev,
  onNext,
}: {
  platform: DevicePlatform;
  step: TutorialStepSpec;
  totalSteps: number;
  onPrev: () => void;
  onNext: () => void;
}) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const pulseRingRef = useRef<SVGCircleElement | null>(null);
  const popupLayerRef = useRef<SVGGElement | null>(null);

  useEffect(() => {
    if (prefersReducedMotion()) return;
    const stage = stageRef.current;
    const ring = pulseRingRef.current;
    const popup = popupLayerRef.current;

    try {
      if (stage) {
        remove(stage);
        animate(stage, {
          opacity: [0.65, 1],
          scale: [0.985, 1],
          duration: 220,
          ease: 'outCubic',
        });
      }
      if (popup) {
        remove(popup);
        animate(popup, {
          opacity: [0, 1],
          translateY: [10, 0],
          ease: createSpring({ stiffness: 380, damping: 28, mass: 0.8 }),
        });
      }
      if (ring) {
        remove(ring);
        animate(ring, {
          r: [6, 17],
          opacity: [0.95, 0],
          duration: 1250,
          loop: true,
          ease: 'outQuad',
        });
      }
    } catch {
      // Фоллбэк для jsdom в тестах.
    }
  }, [platform, step.visualKind]);

  // Координаты точки акцента (пульсирующего касания) в SVG 260x320
  const tapCoords: Record<TutorialStepSpec['visualKind'], { cx: number; cy: number }> = {
    'android-open': { cx: 130, cy: 52 },
    'android-menu': { cx: 214, cy: 52 },
    'android-select': { cx: 158, cy: 132 },
    'android-confirm': { cx: 176, cy: 204 },
    'android-home': { cx: 76, cy: 112 },
    'ios-open': { cx: 130, cy: 268 },
    'ios-share': { cx: 130, cy: 274 },
    'ios-add-home': { cx: 130, cy: 216 },
    'ios-confirm': { cx: 202, cy: 76 },
    'desktop-open': { cx: 112, cy: 62 },
    'desktop-omnibox': { cx: 212, cy: 62 },
    'desktop-confirm': { cx: 184, cy: 142 },
    'desktop-window': { cx: 130, cy: 162 },
  };

  const tap = tapCoords[step.visualKind];
  const isHomeStep = step.visualKind === 'android-home';
  const isDesktop = platform === 'desktop';

  return (
    <LinearSurface padding="14px">
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: '10px',
        }}
      >
        <span
          className="tabular"
          style={{
            fontSize: '12px',
            fontWeight: 600,
            color: 'var(--text-secondary)',
          }}
        >
          Наглядная схема · Шаг {step.step} из {totalSteps}
        </span>
        <LinearBadge
          label={
            platform === 'android'
              ? 'Android · Chrome'
              : platform === 'ios'
                ? 'iPhone · Safari'
                : 'ПК · Браузер'
          }
        />
      </div>

      <div
        ref={stageRef}
        style={{
          borderRadius: '8px',
          background: 'var(--bg)',
          border: '1px solid var(--border-subtle)',
          padding: '10px',
          display: 'flex',
          justifyContent: 'center',
        }}
      >
        <svg
          viewBox="0 0 260 310"
          width="100%"
          style={{ maxWidth: '260px', height: 'auto', display: 'block' }}
          role="img"
          aria-label={`Иллюстрация шага ${step.step}: ${step.title}`}
        >
          {isDesktop ? (
            /* Макет окна компьютера */
            <g>
              <rect
                x="14"
                y="30"
                width="232"
                height="220"
                rx="10"
                fill="#151516"
                stroke="#2E3035"
                strokeWidth="1.5"
              />
              {/* Верхняя панель окна */}
              <rect x="15" y="31" width="230" height="18" rx="9" fill="#1C1D1F" />
              <circle cx="27" cy="40" r="3" fill="#EB5757" />
              <circle cx="37" cy="40" r="3" fill="#E5993E" />
              <circle cx="47" cy="40" r="3" fill="#4CB782" />

              {step.visualKind !== 'desktop-window' ? (
                <>
                  {/* Адресная строка браузера */}
                  <rect
                    x="22"
                    y="53"
                    width="216"
                    height="18"
                    rx="5"
                    fill="#08090A"
                    stroke="#222326"
                  />
                  <text x="30" y="65" fill="#8A8F98" fontSize="8.5" fontFamily="Inter">
                    расписание.нхтк.рф
                  </text>
                  {/* Кнопка установки в адресной строке */}
                  <rect
                    x="202"
                    y="55.5"
                    width="20"
                    height="13"
                    rx="3.5"
                    fill={
                      step.visualKind === 'desktop-omnibox' ? '#5E6AD2' : '#1C1D1F'
                    }
                    stroke="#5E6AD2"
                    strokeWidth="0.9"
                  />
                  <path
                    d="M212 58v5m0 0l-2-2m2 2l2-2M208 65h8"
                    stroke="#F7F8F8"
                    strokeWidth="1.1"
                    strokeLinecap="round"
                  />
                </>
              ) : (
                <text
                  x="64"
                  y="43"
                  fill="#F7F8F8"
                  fontSize="8.5"
                  fontWeight="600"
                  fontFamily="Inter"
                >
                  Расписание НХТК — Standalone
                </text>
              )}

              {/* Содержимое приложения внутри окна ПК */}
              <rect
                x="24"
                y="80"
                width="54"
                height="158"
                rx="5"
                fill="#08090A"
                stroke="#222326"
              />
              <rect x="30" y="90" width="42" height="8" rx="2" fill="#5E6AD2" opacity="0.3" />
              <rect x="30" y="104" width="36" height="6" rx="2" fill="#222326" />
              <rect x="30" y="115" width="38" height="6" rx="2" fill="#222326" />

              <rect
                x="84"
                y="80"
                width="152"
                height="48"
                rx="6"
                fill="#1C1D1F"
                stroke="#4CB782"
                strokeWidth="1"
              />
              <text x="92" y="95" fill="#4CB782" fontSize="8" fontWeight="600" fontFamily="Inter">
                Идёт сейчас · 1 пара
              </text>
              <text x="92" y="109" fill="#F7F8F8" fontSize="9" fontWeight="600" fontFamily="Inter">
                Расписание НХТК
              </text>
              <rect
                x="84"
                y="134"
                width="152"
                height="32"
                rx="6"
                fill="#08090A"
                stroke="#222326"
              />
              <rect
                x="84"
                y="172"
                width="152"
                height="32"
                rx="6"
                fill="#08090A"
                stroke="#222326"
              />

              {/* Всплывающее окно подтверждения на шаге 3 */}
              {step.visualKind === 'desktop-confirm' && (
                <g ref={popupLayerRef}>
                  <rect
                    x="112"
                    y="76"
                    width="120"
                    height="82"
                    rx="7"
                    fill="#1C1D1F"
                    stroke="#5E6AD2"
                    strokeWidth="1.2"
                  />
                  <text
                    x="122"
                    y="93"
                    fill="#F7F8F8"
                    fontSize="8.5"
                    fontWeight="600"
                    fontFamily="Inter"
                  >
                    Установить приложение?
                  </text>
                  <text x="122" y="107" fill="#8A8F98" fontSize="7.5" fontFamily="Inter">
                    Расписание НХТК
                  </text>
                  <rect x="156" y="131" width="66" height="19" rx="4" fill="#5E6AD2" />
                  <text
                    x="189"
                    y="143"
                    textAnchor="middle"
                    fill="#F7F8F8"
                    fontSize="8"
                    fontWeight="600"
                    fontFamily="Inter"
                  >
                    Установить
                  </text>
                </g>
              )}

              {/* Подставка монитора */}
              <path d="M110 250h40l6 18h-52z" fill="#1C1D1F" stroke="#2E3035" />
            </g>
          ) : (
            /* Макет смартфона Android / iPhone */
            <g>
              <rect
                x="34"
                y="12"
                width="192"
                height="286"
                rx="22"
                fill="#151516"
                stroke="#2E3035"
                strokeWidth="1.8"
              />
              {/* Вырез динамика / Dynamic Island */}
              <rect x="104" y="20" width="52" height="7" rx="3.5" fill="#08090A" />

              {isHomeStep ? (
                /* Главный экран смартфона с установленной иконкой */
                <g ref={popupLayerRef}>
                  <rect x="44" y="36" width="172" height="248" rx="14" fill="#08090A" />
                  {/* Иконка Расписание НХТК */}
                  <rect
                    x="56"
                    y="88"
                    width="42"
                    height="42"
                    rx="10"
                    fill="#151516"
                    stroke="#5E6AD2"
                    strokeWidth="1.5"
                  />
                  <rect
                    x="66"
                    y="99"
                    width="22"
                    height="19"
                    rx="4"
                    fill="#1C1D1F"
                    stroke="#5E6AD2"
                    strokeWidth="1.4"
                  />
                  <circle cx="72" cy="110" r="2" fill="#4CB782" />
                  <circle cx="78" cy="110" r="2" fill="#5E6AD2" />
                  <circle cx="84" cy="110" r="2" fill="#F7F8F8" />
                  <text
                    x="77"
                    y="143"
                    textAnchor="middle"
                    fill="#F7F8F8"
                    fontSize="7.5"
                    fontWeight="600"
                    fontFamily="Inter"
                  >
                    Расписание
                  </text>

                  {/* Соседние нейтральные иконки */}
                  <rect x="114" y="88" width="42" height="42" rx="10" fill="#151516" stroke="#222326" />
                  <rect x="166" y="88" width="38" height="42" rx="10" fill="#151516" stroke="#222326" />
                  <text
                    x="130"
                    y="206"
                    textAnchor="middle"
                    fill="#4CB782"
                    fontSize="9"
                    fontWeight="600"
                    fontFamily="Inter"
                  >
                    Готово к запуску!
                  </text>
                </g>
              ) : (
                <>
                  {/* Экран браузера внутри телефона */}
                  <rect x="44" y="36" width="172" height="248" rx="14" fill="#08090A" />

                  {/* Верхняя строка браузера Android Chrome */}
                  {platform === 'android' && (
                    <g>
                      <rect
                        x="50"
                        y="42"
                        width="146"
                        height="20"
                        rx="10"
                        fill="#151516"
                        stroke="#222326"
                      />
                      <text x="60" y="55" fill="#8A8F98" fontSize="8" fontFamily="Inter">
                        расписание.нхтк.рф
                      </text>
                      {/* Три точки меню */}
                      <circle cx="206" cy="47" r="1.4" fill="#F7F8F8" />
                      <circle cx="206" cy="52" r="1.4" fill="#F7F8F8" />
                      <circle cx="206" cy="57" r="1.4" fill="#F7F8F8" />
                    </g>
                  )}

                  {/* Контент страницы приложения */}
                  <rect
                    x="52"
                    y="72"
                    width="156"
                    height="52"
                    rx="7"
                    fill="#151516"
                    stroke="#4CB782"
                    strokeWidth="1"
                  />
                  <text x="60" y="88" fill="#4CB782" fontSize="8" fontWeight="600" fontFamily="Inter">
                    Идёт сейчас · 1 пара
                  </text>
                  <text x="60" y="102" fill="#F7F8F8" fontSize="9" fontWeight="600" fontFamily="Inter">
                    Расписание НХТК
                  </text>
                  <text x="60" y="115" fill="#8A8F98" fontSize="7.5" fontFamily="Inter">
                    Конец пары через 42 мин
                  </text>

                  <rect x="52" y="132" width="156" height="34" rx="6" fill="#151516" stroke="#222326" />
                  <rect x="52" y="172" width="156" height="34" rx="6" fill="#151516" stroke="#222326" />

                  {/* Нижняя панель Safari на iOS */}
                  {platform === 'ios' && (
                    <g>
                      <rect
                        x="46"
                        y="256"
                        width="168"
                        height="26"
                        rx="8"
                        fill="#151516"
                        stroke="#222326"
                      />
                      {/* Кнопка Поделиться по центру */}
                      <rect
                        x="118"
                        y="260"
                        width="24"
                        height="18"
                        rx="5"
                        fill={step.visualKind === 'ios-share' ? '#5E6AD2' : '#1C1D1F'}
                      />
                      <path
                        d="M130 263v8M127 266l3-3 3 3M125 270v5h10v-5"
                        stroke="#F7F8F8"
                        strokeWidth="1.2"
                        fill="none"
                        strokeLinecap="round"
                      />
                    </g>
                  )}

                  {/* Выпадающее меню Android (шаг 3) */}
                  {step.visualKind === 'android-select' && (
                    <g ref={popupLayerRef}>
                      <rect
                        x="94"
                        y="64"
                        width="118"
                        height="96"
                        rx="7"
                        fill="#1C1D1F"
                        stroke="#2E3035"
                      />
                      <text x="104" y="82" fill="#8A8F98" fontSize="8" fontFamily="Inter">
                        Новая вкладка
                      </text>
                      <text x="104" y="100" fill="#8A8F98" fontSize="8" fontFamily="Inter">
                        Закладки
                      </text>
                      <rect
                        x="98"
                        y="116"
                        width="110"
                        height="26"
                        rx="5"
                        fill="rgba(94,106,210,0.22)"
                        stroke="#5E6AD2"
                      />
                      <text
                        x="105"
                        y="132"
                        fill="#F7F8F8"
                        fontSize="8"
                        fontWeight="600"
                        fontFamily="Inter"
                      >
                        Установить приложение
                      </text>
                    </g>
                  )}

                  {/* Системный диалог Android (шаг 4) */}
                  {step.visualKind === 'android-confirm' && (
                    <g ref={popupLayerRef}>
                      <rect
                        x="54"
                        y="138"
                        width="152"
                        height="86"
                        rx="9"
                        fill="#1C1D1F"
                        stroke="#5E6AD2"
                      />
                      <text
                        x="64"
                        y="158"
                        fill="#F7F8F8"
                        fontSize="8.5"
                        fontWeight="600"
                        fontFamily="Inter"
                      >
                        Установить приложение?
                      </text>
                      <text x="64" y="173" fill="#8A8F98" fontSize="8" fontFamily="Inter">
                        Расписание НХТК
                      </text>
                      <rect x="142" y="193" width="56" height="20" rx="5" fill="#5E6AD2" />
                      <text
                        x="170"
                        y="206"
                        textAnchor="middle"
                        fill="#F7F8F8"
                        fontSize="8"
                        fontWeight="600"
                        fontFamily="Inter"
                      >
                        Установить
                      </text>
                    </g>
                  )}

                  {/* Шторка iOS Share Sheet (шаг 3) */}
                  {step.visualKind === 'ios-add-home' && (
                    <g ref={popupLayerRef}>
                      <rect
                        x="46"
                        y="150"
                        width="168"
                        height="132"
                        rx="12"
                        fill="#1C1D1F"
                        stroke="#2E3035"
                      />
                      <text x="58" y="172" fill="#8A8F98" fontSize="8" fontFamily="Inter">
                        Скопировать ссылку
                      </text>
                      <rect
                        x="52"
                        y="198"
                        width="156"
                        height="30"
                        rx="6"
                        fill="rgba(94,106,210,0.22)"
                        stroke="#5E6AD2"
                      />
                      <text
                        x="62"
                        y="216"
                        fill="#F7F8F8"
                        fontSize="8.5"
                        fontWeight="600"
                        fontFamily="Inter"
                      >
                        На экран «Домой»
                      </text>
                      <text
                        x="196"
                        y="217"
                        textAnchor="middle"
                        fill="#5E6AD2"
                        fontSize="12"
                        fontWeight="700"
                      >
                        +
                      </text>
                    </g>
                  )}

                  {/* Подтверждение iOS «Добавить» (шаг 4) */}
                  {step.visualKind === 'ios-confirm' && (
                    <g ref={popupLayerRef}>
                      <rect
                        x="46"
                        y="56"
                        width="168"
                        height="160"
                        rx="12"
                        fill="#1C1D1F"
                        stroke="#2E3035"
                      />
                      <text x="56" y="78" fill="#8A8F98" fontSize="8" fontFamily="Inter">
                        Отменить
                      </text>
                      <text
                        x="204"
                        y="78"
                        textAnchor="end"
                        fill="#5E6AD2"
                        fontSize="8.5"
                        fontWeight="700"
                        fontFamily="Inter"
                      >
                        Добавить
                      </text>
                      <rect
                        x="56"
                        y="96"
                        width="148"
                        height="42"
                        rx="7"
                        fill="#151516"
                        stroke="#222326"
                      />
                      <rect x="64" y="105" width="24" height="24" rx="5" fill="#5E6AD2" />
                      <text
                        x="96"
                        y="120"
                        fill="#F7F8F8"
                        fontSize="8.5"
                        fontWeight="600"
                        fontFamily="Inter"
                      >
                        Расписание НХТК
                      </text>
                    </g>
                  )}
                </>
              )}
            </g>
          )}

          {/* Анимированный индикатор касания / фокуса Anime.js */}
          <g pointerEvents="none">
            <circle
              ref={pulseRingRef}
              cx={tap.cx}
              cy={tap.cy}
              r="10"
              fill="none"
              stroke="#5E6AD2"
              strokeWidth="2"
            />
            <circle cx={tap.cx} cy={tap.cy} r="4.5" fill="#5E6AD2" />
          </g>
        </svg>
      </div>

      <div
        style={{
          marginTop: '10px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '8px',
        }}
      >
        <button type="button" className="btn-outlined" onClick={onPrev}>
          Назад
        </button>
        <span
          style={{
            fontSize: '12px',
            fontWeight: 500,
            color: 'var(--text-primary)',
            textAlign: 'center',
            flex: 1,
          }}
        >
          {step.title}
        </span>
        <button type="button" className="btn-filled" onClick={onNext}>
          Далее
        </button>
      </div>
    </LinearSurface>
  );
}
