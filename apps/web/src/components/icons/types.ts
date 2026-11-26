import { useEffect, useRef, type RefObject, type SVGProps } from "react";

/** Standard stroke width for 24×24 outline icons */
export const DEFAULT_STROKE_WIDTH = 2;

/** Scale stroke to match DEFAULT_STROKE_WIDTH on non-24 viewBoxes */
export function scaledStrokeWidth(
  strokeWidth: number,
  viewBoxSize: number,
): number {
  return strokeWidth * (viewBoxSize / 24);
}

export type IconEasing =
  | "linear"
  | "easeIn"
  | "easeOut"
  | "easeInOut"
  | "circIn"
  | "circOut"
  | "circInOut"
  | "backIn"
  | "backOut"
  | "backInOut"
  | "anticipate";

export interface AnimatedIconProps extends Omit<
  SVGProps<SVGSVGElement>,
  | "ref"
  | "onAnimationStart"
  | "onAnimationEnd"
  | "onAnimationIteration"
  | "onDrag"
  | "onDragEnd"
  | "onDragEnter"
  | "onDragExit"
  | "onDragLeave"
  | "onDragOver"
  | "onDragStart"
  | "onDrop"
  | "values"
> {
  /** Icon size in pixels or CSS string */
  size?: number | string;
  /** Icon color (defaults to currentColor) */
  color?: string;
  /** SVG stroke width */
  strokeWidth?: number;
  /** Additional CSS classes */
  className?: string;
}

export interface AnimatedIconHandle {
  startAnimation: () => void;
  stopAnimation: () => void;
}

/**
 * Initiates and resets an animated icon only when its enclosing interactive
 * trigger (button, link, or element with `[data-icon-hover]`) is hovered.
 */
export function useTriggerHoverAnimation(
  scope: RefObject<Element | null>,
  start: () => void,
  stop: () => void,
): void {
  const handlersRef = useRef({ start, stop });
  handlersRef.current = { start, stop };

  useEffect(() => {
    const el = scope.current;
    if (!el) return;
    const trigger = el.closest('button, a, [role="button"], [data-icon-hover]');
    if (!trigger) return;

    const handleEnter = () => {
      if (trigger instanceof HTMLButtonElement && trigger.disabled) return;
      if (trigger.getAttribute("aria-disabled") === "true") return;
      handlersRef.current.start();
    };

    const handleLeave = () => {
      handlersRef.current.stop();
    };

    trigger.addEventListener("mouseenter", handleEnter);
    trigger.addEventListener("mouseleave", handleLeave);
    return () => {
      trigger.removeEventListener("mouseenter", handleEnter);
      trigger.removeEventListener("mouseleave", handleLeave);
    };
  }, [scope]);
}
