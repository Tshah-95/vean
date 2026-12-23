// Draws a recording back as the app drew it, letting the shot restyle any part, hold its words
// back, or turn it into another recording of the same place.
import { type CSSProperties, createElement, type ReactNode } from "react";
import type { Look } from "../looks";
import { linear } from "../looks";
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
  ".vean-recording * { box-sizing: content-box; margin: 0; padding: 0; border-width: 0; max-width: none; }";

type Dress = { style?: CSSProperties; write?: number };

/** What the shot does to each part right now: its paint, how far it has arrived, who is quiet. */
function dressing(recording: Recording, thing: Thing, look: Look) {
  const dress = new Map<Part, Dress>();
  const add = (part: Part, style: CSSProperties) => {
    const had = dress.get(part) ?? {};
    dress.set(part, { ...had, style: { ...had.style, ...style } });
  };
  const named = (name: string) => pick(recording, thing.parts?.[name] ?? { name });
  // "*" is the whole of it, which the drawing takes care of.
  for (const [name, style] of Object.entries(thing.paint ?? {}))
    if (name !== "*") for (const [, part] of named(name)) add(part, style as CSSProperties);
  for (const [name, { how, pieces }] of Object.entries(look.shown)) {
    named(name).forEach(([, part], i) => {
      const p = pieces[i] ?? 1;
      if (how === "write") dress.set(part, { ...dress.get(part), write: p });
      else if (how === "fade") add(part, { opacity: p });
      else if (how === "pop")
        add(part, { opacity: linear(p, 0, 0.5), transform: `scale(${0.6 + 0.4 * p})` });
      else add(part, { opacity: p, transform: `translateY(${(1 - p) * 12}px)` });
    });
  }
  if (look.quiet) {
    const loud = new Set(named(look.quiet.part).map(([, part]) => part));
    const [first] = loud;
    for (const part of Object.values(recording.parts))
      if (first && part.kind === first.kind && !loud.has(part))
        add(part, { opacity: look.quiet.to });
  }
  return dress;
}

export function DrawRecording({
  recording,
  thing,
  look,
}: {
  recording: Recording;
  thing: Thing;
  look: Look;
}) {
  const dress = dressing(recording, thing, look);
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
      style: now?.style ? { ...styleFor(node.style), ...now.style } : styleFor(node.style),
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
