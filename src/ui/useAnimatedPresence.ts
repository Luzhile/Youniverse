import { useEffect, useState } from 'react';

/**
 * Keeps a UI surface mounted during its Bezier exit animation before unmounting.
 * Returns { mounted, exiting } so components can swap enter -> exit CSS classes cleanly.
 */
export function useAnimatedPresence(isOpen: boolean, exitDurationMs = 340): {
  mounted: boolean;
  exiting: boolean;
} {
  const [mounted, setMounted] = useState(isOpen);
  const [exiting, setExiting] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setMounted(true);
      setExiting(false);
      return;
    }
    if (!mounted) return;
    setExiting(true);
    const timer = setTimeout(() => {
      setMounted(false);
      setExiting(false);
    }, exitDurationMs);
    return () => clearTimeout(timer);
  }, [isOpen, mounted, exitDurationMs]);

  return { mounted, exiting };
}
