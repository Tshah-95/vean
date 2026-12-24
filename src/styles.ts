// Styles: what several objects share, said once. An object that is "like" one takes everything the
// style says and adds or replaces its own.
import type { Shot, Thing } from "./shot";

const known = new WeakMap<Shot, Record<string, Thing>>();

/** Every object in full: what its style says, then what it says itself. */
export function things(shot: Shot): Record<string, Thing> {
  const had = known.get(shot);
  if (had) return had;
  const styles = shot.styles ?? {};
  for (const name of Object.keys(styles)) {
    if (shot.objects[name]) throw new Error(`"${name}" is both an object and a style.`);
    if ("like" in styles[name]) throw new Error(`The style "${name}" cannot be like another.`);
  }
  const full = Object.entries(shot.objects).map(([id, { like, ...own }]) => {
    const style = like === undefined ? {} : styles[like];
    if (!style)
      throw new Error(
        `"${id}" is like "${like}", but the styles are: ${Object.keys(styles).join(", ") || "none"}.`,
      );
    const thing = { ...style, ...own };
    if (style.style && own.style) {
      // Its own CSS comes last, so a "fontSize" counts after the style's "font".
      const kept = Object.entries(style.style).filter(([key]) => !(key in (own.style ?? {})));
      thing.style = { ...Object.fromEntries(kept), ...own.style };
    }
    if (!thing.is) throw new Error(`"${id}" does not say what it "is".`);
    // A composition fills the frame, so it need not say where it is.
    if (thing.is === "remotion") {
      thing.at ??= { x: shot.size.w / 2, y: shot.size.h / 2 };
      thing.size ??= shot.size;
    }
    if (!thing.at) throw new Error(`"${id}" does not say where it is: give it an "at".`);
    return [id, thing as Thing];
  });
  const all = beneath(Object.fromEntries(full));
  known.set(shot, all);
  return all;
}

/** The objects with each backdrop drawn under everything that is on it, wherever it was written. */
function beneath(all: Record<string, Thing>) {
  const order = Object.keys(all);
  for (const [id, { backdrop }] of Object.entries(all)) {
    if (backdrop === undefined) continue;
    const under = all[backdrop];
    if (!under) throw new Error(`"${id}" is on "${backdrop}", which is not in the shot.`);
    if (backdrop === id || under.backdrop || under.is === "pointer")
      throw new Error(`"${backdrop}" cannot be the backdrop of "${id}".`);
    const [from, to] = [order.indexOf(backdrop), order.indexOf(id)];
    if (from > to) order.splice(to, 0, ...order.splice(from, 1));
  }
  return Object.fromEntries(order.map((id) => [id, all[id]]));
}

/** The objects that are like a style. */
export const likes = (shot: Shot, style: string) =>
  Object.keys(shot.objects).filter((id) => shot.objects[id].like === style);
