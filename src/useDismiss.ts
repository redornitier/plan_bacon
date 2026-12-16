import { useEffect, type RefObject } from 'react';

// The first button or summary is the trigger. Tab and pointer dismissal
// leave focus on the new destination; only Escape returns it to the trigger.
export function useDismiss(container: RefObject<HTMLElement | null> | null, close: () => void) {
  useEffect(() => {
    const group = container?.current;
    if (!group) return;
    function outside(event: Event) {
      if (!group?.contains(event.target as Node)) close();
    }
    function escape(event: KeyboardEvent) {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      event.preventDefault();
      close();
      group?.querySelector<HTMLElement>('button, summary')?.focus();
    }
    document.addEventListener('pointerdown', outside);
    document.addEventListener('focusin', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('focusin', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [container, close]);
}
