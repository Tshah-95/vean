// Draws a recording back as the app drew it, letting the shot restyle any part, hold its words
// back, or turn it into another recording of the same place.
import { type CSSProperties, createElement, type ReactNode } from "react";
import type { Shift } from "../become";
import { type Hush, type Look, linear, mix } from "../looks";
import { type Element, type Part, pick, type Recording } from "../recording";
import type { Thing } from "../shot";

const camel = (key: string) => {
  const name = key.replace(/-(\w)/g, (_, c) => c.toUpperCase());
  return key.startsWith("-webkit-") ? `Webkit${name.slice(6)}` : name;
};
const styles = new WeakMap<Record<string, string>, CSSProperties>();
function styleFor(style: Record<string, string>) {
  let ready = styles.get(style);
  if (!ready) {
    ready = Object.fromEntries(Object.entries(style).map(([key, value]) => [camel(key), value]));
    styles.set(style, ready);
  }
  return ready;
}

/** Text arriving a word at a time: `p` is how much of it has. */
function Written({ text, p }: { text: string; p: number }) {
  const words = text.split(" ");
  return words.map((word, i) => (
    // biome-ignore lint/suspicious/noArrayIndexKey: a sentence's words are its positions
    <span key={i} style={{ opacity: Math.min(1, Math.max(0, p * (words.length + 2) - i) / 2) }}>
      {i ? ` ${word}` : word}
    </span>
  ));
}

/** A recording keeps only what differs from a bare element, so it is drawn on bare elements. */
const RESET =
  ".vean-recording { isolation: isolate; } .vean-recording * { box-sizing: content-box; margin: 0; padding: 0; border-width: 0; max-width: none; }";

/** What the shot does to one part: things that add up are kept as numbers until they are drawn. */
type Dress = {
  style: CSSProperties;
  opacity: number;
  dx: number;
  dy: number;
  scale: number;
  above?: boolean;
  write?: number;
};

/** What the shot does to each part right now: its paint, how far it has arrived, who is quiet,
 * and where it is on its way to. */
function dressing(recording: Recording, thing: Thing, look: Look, shifts?: Map<Part, Shift>) {
  const dress = new Map<Part, Dress>();
  const on = (part: Part) => {
    let now = dress.get(part);
    if (!now) {
      now = { style: {}, opacity: 1, dx: 0, dy: 0, scale: 1 };
      dress.set(part, now);
    }
    return now;
  };
  const named = (name: string) =>
    pick(recording, thing.parts?.[name] ?? { name }).map(([, part]) => part);
  // "*" is the whole of it, which the drawing takes care of.
  for (const [name, style] of Object.entries(thing.paint ?? {}))
    if (name !== "*") for (const part of named(name)) Object.assign(on(part).style, style);
  for (const [name, { how, pieces }] of Object.entries(look.shown))
    named(name).forEach((part, i) => {
      const p = pieces[i] ?? 1;
      const now = on(part);
      if (how === "write") now.write = p;
      else now.opacity *= how === "pop" ? linear(p, 0, 0.5) : p;
      if (how === "pop") now.scale *= 0.6 + 0.4 * p;
      if (how === "rise") now.dy += (1 - p) * 12;
    });
  if (look.quiet) {
    const { now, before, p } = look.quiet;
    /** How visible each part is while these are picked out. */
    const under = (hush?: Hush) => {
      const loud = new Set(hush ? named(hush.part) : []);
      const [first] = loud;
      return (part: Part) =>
        !hush ||
        !first ||
        loud.has(part) ||
        !(first.label ? part.label === first.label : part.kind === first.kind)
          ? 1
          : hush.to;
    };
    const [was, is] = [under(before), under(now)];
    for (const part of Object.values(recording.parts)) {
      const to = mix(was(part), is(part), p);
      if (to < 1) on(part).opacity *= to;
    }
  }
  for (const [part, { dx, dy, opacity, rises }] of shifts ?? []) {
    const now = on(part);
    now.dx += dx;
    now.dy += dy;
    now.opacity *= opacity;
    now.above = rises;
  }
  return dress;
}

const drawn = ({ style, opacity, dx, dy, scale, above }: Dress): CSSProperties => ({
  ...style,
  ...(opacity < 1 ? { opacity } : {}),
  // A traveller stacks as one piece, moving or not, or a pinned cell of one row would show through
  // another passing over it. The ones on their way up pass over the rest.
  ...(dx || dy || scale !== 1 || above !== undefined
    ? {
        transform: `translate(${dx}px, ${dy}px) scale(${scale})`,
        zIndex: above ? 2 : 1,
        isolation: "isolate",
        ...(style.position ? {} : { position: "relative" }),
      }
    : {}),
});

export function DrawRecording({
  recording,
  thing,
  look,
  shifts,
}: {
  recording: Recording;
  thing: Thing;
  look: Look;
  shifts?: Map<Part, Shift>;
}) {
  const dress = dressing(recording, thing, look, shifts);
  const draw = (node: Element | string, key: number, written?: number): ReactNode => {
    if (typeof node === "string")
      return written === undefined ? node : <Written key={key} text={node} p={written} />;
    const now = node.part ? dress.get(recording.parts[node.part]) : undefined;
    const props: Record<string, unknown> = {
      key,
      ...Object.fromEntries(
        Object.entries(node.attributes ?? {}).map(([name, value]) => [
          name.includes("-") && !/^(aria|data)-/.test(name) ? camel(name) : name,
          value,
        ]),
      ),
      style: now ? { ...styleFor(node.style), ...drawn(now) } : styleFor(node.style),
    };
    if (node.src) Object.assign(props, { src: node.src, alt: "" });
    const inside = node.children.map((child, i) => draw(child, i, now?.write ?? written));
    return createElement(node.tag, props, ...(inside.length ? [inside] : []));
  };
  // What held it in place on its page (a margin, a fixed corner) is the shot's to say now.
  const { tree } = recording;
  const placing = /^(margin-|position$|left$|top$|right$|bottom$|inset|transform$|translate$)/;
  const own = Object.entries(tree.style).filter(([name]) => !placing.test(name));
  const root = {
    ...Object.fromEntries(own),
    position: "relative",
    ...(thing.paint?.["*"] as Record<string, string>),
  };
  return (
    <div className="vean-recording">
      <style>{RESET}</style>
      {draw({ ...tree, style: root }, 0)}
    </div>
  );
}
