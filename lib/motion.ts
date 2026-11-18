import type { CSSProperties } from "react";

/** Position in a staggered sequence: sets the --i custom property the motion classes read. */
export function stagger(index: number): CSSProperties {
  return { "--i": index } as CSSProperties;
}

/**
 * Runs before the page paints. It turns on scroll-reveal hiding only when JavaScript
 * works and the visitor hasn't asked for reduced motion, and shows everything anyway if
 * the reveal controller hasn't started within four seconds (a slow or failed load).
 */
export const MOTION_BOOT_SCRIPT = `(function(){try{if(matchMedia('(prefers-reduced-motion: reduce)').matches)return;var d=document.documentElement;d.setAttribute('data-motion','on');setTimeout(function(){if(!window.__dlMotionReady)d.removeAttribute('data-motion')},4000)}catch(e){}})();`;
