import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type RefObject } from 'react';
import { loadPack } from '../data';
import type { StudyIndex } from '../types';
import { arcadeRouteOpen } from './exam-guard';
import { getArcadeStore } from './storage';

export function useArcade() {
  const store = getArcadeStore();
  return { ...useSyncExternalStore(store.subscribe, store.getSnapshot), store };
}

export function useArcadeRoute(index: StudyIndex) {
  const route = window.location.hash;
  const mounted = useRef(false);
  useLayoutEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, [route]);
  return useCallback(() => mounted.current && arcadeRouteOpen(index, route), [index, route]);
}

export function useArcadePack<T>(name: string | undefined, allowed: () => boolean) {
  const [state, setState] = useState<{ name: string; data?: T; error?: string }>();
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (!name || !allowed()) return;
    let active = true;
    void loadPack<T>(name).then(data => {
      if (active && allowed()) setState({ name, data });
    }, (error: unknown) => {
      if (active && allowed()) setState({ name, error: error instanceof Error ? error.message : '题包打开失败。' });
    });
    return () => { active = false; };
  }, [name, allowed, retry]);
  return {
    data: name !== undefined && state?.name === name ? state?.data : undefined,
    error: name !== undefined && state?.name === name ? state?.error : undefined,
    retry: () => { setState(undefined); setRetry(count => count + 1); },
  };
}

let tutorGate: { route: string; before: () => Promise<boolean> } | undefined;

export async function openArcadeHeaderTutor(route: string) {
  if (tutorGate?.route === route) return tutorGate.before();
  // The whole arcade route registers its gate once the guarded page is ready.
  return false;
}

export function useArcadeTutorGate(before: () => Promise<boolean>, active = true) {
  const route = window.location.hash;
  useLayoutEffect(() => {
    if (!active) return;
    const gate = { route, before };
    tutorGate = gate;
    return () => { if (tutorGate === gate) tutorGate = undefined; };
  }, [route, before, active]);
}

export function useArcadeKeys(region: RefObject<HTMLElement | null>, disabled: boolean, onEscape: () => void) {
  useEffect(() => {
    if (disabled) return;
    function keydown(event: KeyboardEvent) {
      const root = region.current;
      const target = event.target;
      if (!root || !(target instanceof HTMLElement) || event.defaultPrevented || event.isComposing || event.keyCode === 229 ||
        event.altKey || event.ctrlKey || event.metaKey || target.closest('input, textarea, select, [contenteditable], [role="dialog"]')) return;
      if (!root.contains(target) && target !== document.body && target !== document.getElementById('main-content')) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        if (!event.repeat) onEscape();
        return;
      }
      const actions = [...root.querySelectorAll<HTMLButtonElement>('button[data-arcade-action]:enabled')]
        .filter(action => action.getClientRects().length > 0);
      if (/^[1-4]$/u.test(event.key)) {
        const button = actions.find(action => action.dataset.arcadeAction === event.key) ??
          actions.filter(action => action.dataset.arcadeAction === '')[Number(event.key) - 1] ??
          root.querySelectorAll<HTMLInputElement>('.question-options input[type="radio"]:enabled')[Number(event.key) - 1];
        if (button && !event.repeat) {
          event.preventDefault();
          button.focus();
          button.click();
        }
      }
      if (actions.length && ['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp'].includes(event.key)) {
        const delta = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : -1;
        const current = actions.indexOf(target as HTMLButtonElement);
        const next = current === -1 ? (delta > 0 ? 0 : actions.length - 1) : (current + delta + actions.length) % actions.length;
        event.preventDefault();
        actions[next].focus();
      }
    }
    window.addEventListener('keydown', keydown);
    return () => window.removeEventListener('keydown', keydown);
  }, [region, disabled, onEscape]);
}
