// What a viewer would trip on: a click that misses, words gone before they are read, a move too
// quick to see, a thing left outside the frame.
import { lookAt, type Sources } from "./looks";
import { reading } from "./scenes";
import type { Shot } from "./shot";
import { things } from "./styles";
import { type Solved, seconds } from "./time";

export type Finding = { at: number; say: string };

const flat = (text: string) => text.replace(/\s+/g, " ");

export function check(shot: Shot, solved: Solved, sources: Sources): Finding[] {
  const found: Finding[] = [];
  const { spans, ends } = solved;
  for (const [id, move] of Object.entries(solved.moves)) {
    const { start, end } = spans[id];
    const thing = things(shot)[move.object];
    const seen = () => lookAt(shot, solved, sources, (start + end) / 2)[move.object].opacity > 0.01;
    if (move.does !== "press" && end > 0 && end - start < 0.149 && seen())
      found.push({ at: start, say: `“${move.name}” is so quick it reads as a jump.` });
    if (move.does === "press" && move.to) {
      const looks = lookAt(shot, solved, sources, start);
      const trip = Object.entries(solved.moves)
        .filter(([, m]) => m.object === move.object && m.does === "travel")
        .findLast(([other]) => spans[other].start < start);
      if (!trip || trip[1].to !== move.to)
        found.push({
          at: start,
          say: `“${move.name}” presses ${move.to}, but the pointer is not there.`,
        });
      else if (spans[trip[0]].end > start + 0.001)
        found.push({ at: start, say: `“${move.name}” presses while the pointer is still moving.` });
      if (looks[move.object].opacity < 0.5)
        found.push({
          at: start,
          say: `“${move.name}” is pressed by a pointer nobody can see. After it leaves, it has to appear again.`,
        });
      if (looks[move.to.split(".")[0]].opacity < 0.5)
        found.push({ at: start, say: `“${move.name}” presses ${move.to} before it can be seen.` });
    }
    if (move.does === "appear" && thing.is === "text" && thing.says) {
      const gone = Object.entries(solved.moves)
        .filter(([, m]) => m.object === move.object && m.does === "leave")
        .map(([other]) => spans[other].start)
        .filter((at) => at > start);
      const held = Math.min(...gone, ends) - Math.max(0, end);
      const needs = reading(thing.says);
      if (held < needs)
        found.push({
          at: Math.max(0, end),
          say: `"${flat(thing.says)}" holds for ${seconds(held)}, and needs about ${seconds(needs)} to be read.`,
        });
    }
    if (end > ends + 0.001)
      found.push({ at: ends, say: `The shot ends before “${move.name}” does.` });
  }
  // Every half second: anything mostly visible that has slid mostly out of the frame.
  const seen = new Set<string>();
  for (let t = 0; t < ends; t += 0.5)
    for (const [id, { rect, opacity }] of Object.entries(lookAt(shot, solved, sources, t))) {
      const moving = Object.entries(solved.moves).some(
        ([other, m]) =>
          m.object === id && t > spans[other].start && t < spans[other].end && m.does !== "play",
      );
      if (
        seen.has(id) ||
        moving ||
        opacity < 0.9 ||
        !rect.w ||
        ["pointer", "box"].includes(things(shot)[id].is)
      )
        continue;
      const w = Math.min(rect.x + rect.w, shot.size.w) - Math.max(rect.x, 0);
      const h = Math.min(rect.y + rect.h, shot.size.h) - Math.max(rect.y, 0);
      if (Math.max(0, w) * Math.max(0, h) < 0.9 * rect.w * rect.h) {
        seen.add(id);
        found.push({ at: t, say: `${id} is partly outside the frame.` });
      }
    }
  return found.sort((a, b) => a.at - b.at);
}
