"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";

declare global {
  interface Window {
    __dlMotionReady?: boolean;
  }
}

/**
 * Reveals [data-reveal] elements as they scroll into view, once each. Elements that
 * arrive together are staggered in reading order. Renders nothing.
 */
export function MotionController() {
  const pathname = usePathname();

  useEffect(() => {
    window.__dlMotionReady = true;
    if (document.documentElement.getAttribute("data-motion") !== "on") return;

    const reveal = (element: Element) => element.setAttribute("data-revealed", "");

    const observer = new IntersectionObserver(
      (entries) => {
        const arriving = entries.filter((e) => e.isIntersecting).map((e) => e.target as HTMLElement);
        arriving
          .sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1))
          .forEach((element, index) => {
            // Keep an author-set stagger; otherwise stagger by arrival order, capped.
            if (!element.style.getPropertyValue("--i")) {
              element.style.setProperty("--i", String(Math.min(index, 5)));
            }
            reveal(element);
            observer.unobserve(element);
          });
      },
      { threshold: 0.12, rootMargin: "0px 0px -6% 0px" },
    );

    document.querySelectorAll("[data-reveal]:not([data-revealed])").forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [pathname]);

  return null;
}
