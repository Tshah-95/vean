// Part of a running app, recorded as elements with their styles and as named parts with boxes.
import type { Pick, Rect, Size } from "./shot";

export type Element = {
  tag: string;
  style: Record<string, string>;
  part?: string;
  src?: string;
  attributes?: Record<string, string>;
  children: (Element | string)[];
};
export type Part = Rect & {
  says: string;
  kind: "day" | "link" | "button" | "option" | "text";
  /** The label it was recorded under and its place among those, from 0. */
  label?: string;
  nth?: number;
};
export type Recording = {
  from: string;
  taken: string;
  how: { css: string; wide: number; labels: Record<string, string> };
  at: { x: number; y: number };
  size: Size;
  /** The color it sat on. */
  ground: string;
  tree: Element;
  parts: Record<string, Part>;
};

/** The parts a pick stands for: in the page's order, or the smallest first when it says words. */
export function pick(recording: Recording, { says, kind, label, name }: Pick): [string, Part][] {
  const found = Object.entries(recording.parts).filter(
    ([id, part]) =>
      (!name || id === name) &&
      (!kind || part.kind === kind) &&
      (!label || part.label === label) &&
      (!says || part.says.includes(says)),
  );
  if (says) found.sort(([, a], [, b]) => a.w * a.h - b.w * b.h);
  return found;
}
