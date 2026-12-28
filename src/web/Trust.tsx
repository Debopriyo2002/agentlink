"use client";
import { useEffect, useRef, useState } from "react";

/** Shows a trust score out of 100, and counts to the new score when it changes. */
export function Trust({ trust }: { trust: number }) {
  const value = Math.round(trust * 100);
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  useEffect(() => {
    const start = from.current;
    const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const began = performance.now();
    let frame = requestAnimationFrame(function step(now) {
      const progress = reduceMotion ? 1 : Math.min(1, Math.max(0, (now - began) / 600));
      from.current = start + (value - start) * progress;
      setShown(Math.round(from.current));
      if (progress < 1) frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [value]);
  return <span className="trust"><strong>{shown}</strong> trust</span>;
}
