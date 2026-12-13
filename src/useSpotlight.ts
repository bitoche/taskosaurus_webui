import { useEffect, useRef } from 'react';

export function useSpotlight(frameKey?: string, enabled = true) {
  const frame = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const element = frame.current;
    if (!element || !enabled) return;
    let active = true;
    let remove: (() => void) | undefined;
    const asset = new URL('/assets/moments/moments.js', document.baseURI).href;
    void import(/* @vite-ignore */ asset).then(async module => {
      if (!active) return;
      const effect = await module.mount(element);
      if (active) remove = () => effect?.destroy?.();
      else effect?.destroy?.();
    }).catch(() => { /* Календарь доступен и без подсветки. */ });
    return () => { active = false; remove?.(); };
  }, [frameKey, enabled]);

  return frame;
}
