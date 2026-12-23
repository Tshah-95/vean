// One recording turning into another. A keyed part in both is the same thing: it travels from where
// it was to where it is, and only what changed about it is seen to change. The rest arrives or
// leaves. A ranking, a filtered list, an opened menu and a changed total are all this.
import type { Part, Recording } from "./recording";

export type Shift = { dx: number; dy: number; opacity: number; rises: boolean };

const span = (t: number, from: number, to: number) =>
  Math.min(1, Math.max(0, (t - from) / (to - from)));

/** The parts that travel as themselves: the ones named by their own key, not by what holds them. */
const travellers = (recording: Recording) =>
  Object.entries(recording.parts).filter(([, part]) => part.key && part.own);

/**
 * How each traveller is shifted, `p` of the way through, in the recording being left and in the
 * one being entered. Both layers put the same thing at the same spot, so laying the new over the
 * old shows only the difference.
 */
export function become(from: Recording, to: Recording, p: number) {
  const leaving = new Map<Part, Shift>();
  const entering = new Map<Part, Shift>();
  for (const [id, was] of travellers(from)) {
    const is = to.parts[id];
    if (!is) {
      leaving.set(was, { dx: 0, dy: 0, opacity: 1 - span(p, 0, 0.35), rises: false });
      continue;
    }
    const dx = is.x - was.x;
    const dy = is.y - was.y;
    leaving.set(was, { dx: dx * p, dy: dy * p, opacity: 1, rises: dy < 0 });
    entering.set(is, { dx: -dx * (1 - p), dy: -dy * (1 - p), opacity: 1, rises: dy < 0 });
  }
  for (const [id, is] of travellers(to))
    if (!from.parts[id]) entering.set(is, { dx: 0, dy: 0, opacity: span(p, 0.6, 1), rises: false });
  return { leaving, entering, over: span(p, 0.15, 0.55) };
}
