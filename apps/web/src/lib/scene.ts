import { useCallback, useEffect, useRef, useState } from 'react';

export const stillness = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * A short picture that plays once, when the reader reaches it. Until then, with scripts off, and for anyone who asked
 * for less motion, it shows its last step, so nothing on the page depends on having seen it move.
 */
export function useScene<T extends HTMLElement>(last: number, stepMs: number) {
  const ref = useRef<T>(null);
  const [step, setStep] = useState(last);
  const [playing, setPlaying] = useState(false);
  const [canPlay, setCanPlay] = useState(false);

  const play = useCallback(() => { setStep(0); setPlaying(true); }, []);

  useEffect(() => {
    const seen = ref.current;
    if (!seen || stillness() || !('IntersectionObserver' in window)) return;
    setCanPlay(true);
    const watch = new IntersectionObserver(([entry]) => {
      if (!entry) return;
      if (entry.intersectionRatio >= 0.45) {
        watch.disconnect();
        play();
      } else if (entry.isIntersecting) setStep(0);
    }, { threshold: [0, 0.45] });
    watch.observe(seen);
    return () => watch.disconnect();
  }, [play]);

  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => setStep((now) => Math.min(now + 1, last)), stepMs);
    return () => window.clearInterval(timer);
  }, [playing, last, stepMs]);

  useEffect(() => { if (step >= last) setPlaying(false); }, [step, last]);

  return { ref, step, playing, canPlay, play, setStep };
}
