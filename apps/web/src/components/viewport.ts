import { useEffect, useRef, useState } from "react";

const whenVisible = (node: HTMLDivElement, activate: () => void) => {
  if (!("IntersectionObserver" in globalThis)) {
    const frame = requestAnimationFrame(activate);

    return () => {
      cancelAnimationFrame(frame);
    };
  }

  const observer = new IntersectionObserver(([entry]) => {
    if (entry?.isIntersecting === true) {
      observer.disconnect();
      activate();
    }
  });

  observer.observe(node);

  return () => {
    observer.disconnect();
  };
};

export const useViewportActivation = (deferred: boolean) => {
  const ref = useRef<HTMLDivElement>(null);
  const [inView, setInView] = useState(false);

  useEffect(() => {
    const node = ref.current;

    return deferred && !inView && node
      ? whenVisible(node, () => {
          setInView(true);
        })
      : undefined;
  }, [deferred, inView]);

  return { ref, active: !deferred || inView };
};
