// Part of a running app, recorded as elements with their styles and as named parts with boxes.
import type { Pick, Rect, Size } from "./shot";

/** What to call something: a selector, and for a thing that moves about, where in it its name is. */
export type Label = string | { css: string; key: string };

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
  /** The name it goes by whatever its place, and whether that name is its own or its holder's. */
  key?: string;
  own?: boolean;
};
export type Recording = {
  from: string;
  taken: string;
  how: { css: string; wide: number; labels: Record<string, Label>; restyle?: string };
  at: { x: number; y: number };
  size: Size;
  /** The color it sat on. */
  ground: string;
  tree: Element;
  parts: Record<string, Part>;
};

/** The parts a pick stands for: in the page's order, or the smallest first when it says words. */
export function pick(
  recording: Recording,
  { says, kind, label, name, key }: Pick,
): [string, Part][] {
  const found = Object.entries(recording.parts).filter(
    ([id, part]) =>
      (!name || id === name) &&
      (!kind || part.kind === kind) &&
      (!label || part.label === label) &&
      (!key || [key].flat().some((words) => part.key?.includes(words))) &&
      (!says || part.says.includes(says)),
  );
  if (says) found.sort(([, a], [, b]) => a.w * a.h - b.w * b.h);
  return found;
}
