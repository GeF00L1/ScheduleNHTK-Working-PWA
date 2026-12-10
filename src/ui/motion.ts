/**
 * Движок микровзаимодействий и анимаций на базе Anime.js (`https://github.com/juliangarnier/anime`).
 * Сохраняет строгую эстетику Linear (быстрый отклик, никаких лишних эффектов),
 * добавляя тактильную каскадную хореографию списков, пружинные диалоги,
 * плавные полосы прогресса таймера и интерактивные SVG-иллюстрации туториала.
 */

import { useEffect, type RefObject } from 'react';
import { animate, createSpring, remove, stagger } from 'animejs';

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** Плавное появление активного экрана (135ms, аналог `LinearPageTransitionsBuilder`). */
export function useScreenTransition(
  ref: RefObject<HTMLElement | null>,
  triggerKey: string | number,
): void {
  useEffect(() => {
    const el = ref.current;
    if (!el || prefersReducedMotion()) return;
    try {
      remove(el);
      animate(el, {
        opacity: [0, 1],
        translateX: [8, 0],
        duration: 140,
        ease: 'outCubic',
      });
    } catch {
      el.style.opacity = '1';
    }
  }, [ref, triggerKey]);
}

/** Каскадное появление карточек пар, групп, изменений и шагов туториала (`[data-anim-item]`). */
export function useStaggerList(
  containerRef: RefObject<HTMLElement | null>,
  triggerKey: string | number,
): void {
  useEffect(() => {
    const root = containerRef.current;
    if (!root || prefersReducedMotion()) return;
    const items = Array.from(
      root.querySelectorAll<HTMLElement>('[data-anim-item]'),
    ).slice(0, 28);
    if (items.length === 0) return;

    try {
      remove(items);
      animate(items, {
        opacity: [0, 1],
        translateY: [6, 0],
        duration: 210,
        delay: stagger(22, { start: 8 }),
        ease: 'outQuart',
      });
    } catch {
      for (const item of items) {
        item.style.opacity = '1';
      }
    }
  }, [containerRef, triggerKey]);
}

/** Пружинное открытие модального окна Linear (`showLinearDialog`). */
export function useDialogMotion(
  backdropRef: RefObject<HTMLElement | null>,
  cardRef: RefObject<HTMLElement | null>,
  open: boolean,
): void {
  useEffect(() => {
    if (!open || prefersReducedMotion()) return;
    const backdrop = backdropRef.current;
    const card = cardRef.current;
    try {
      if (backdrop) {
        remove(backdrop);
        animate(backdrop, {
          opacity: [0, 1],
          duration: 130,
          ease: 'outQuad',
        });
      }
      if (card) {
        remove(card);
        animate(card, {
          opacity: [0, 1],
          scale: [0.965, 1],
          translateY: [6, 0],
          ease: createSpring({ stiffness: 460, damping: 32, mass: 0.75 }),
        });
      }
    } catch {
      // Безболезненный фоллбэк в тестовом окружении jsdom.
    }
  }, [backdropRef, cardRef, open]);
}

/** Плавная анимация полосы прогресса текущей пары или перемены. */
export function useProgressAnimation(
  barRef: RefObject<HTMLElement | null>,
  ratio: number | null,
): void {
  useEffect(() => {
    const bar = barRef.current;
    if (!bar || ratio === null) return;
    const pct = Math.max(2, Math.min(100, Math.round(ratio * 1000) / 10));
    if (prefersReducedMotion()) {
      bar.style.width = `${pct}%`;
      return;
    }
    try {
      remove(bar);
      animate(bar, {
        width: `${pct}%`,
        duration: 420,
        ease: 'outCubic',
      });
    } catch {
      bar.style.width = `${pct}%`;
    }
  }, [barRef, ratio]);
}

/** Микроимпульс кнопки синхронизации по завершении обновления. */
export function pulseElement(el: HTMLElement | null): void {
  if (!el || prefersReducedMotion()) return;
  try {
    remove(el);
    animate(el, {
      scale: [0.9, 1.06, 1],
      duration: 260,
      ease: 'outBack',
    });
  } catch {
    // noop
  }
}
