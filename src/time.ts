// When things happen. A time is seconds ("1.5s") or a point on another move ("fold.end + 0.2s",
// "zoom@40%", "talk(hello).start"), so changing one move carries everything that waits on it.
import { holdOf, stage } from "./scenes";
import type { Move, Shot, Verb } from "./shot";

export type When = string;
export type Span = { start: number; end: number };
export type Solved = {
  /** Every move, the scenes' own among them. */
  moves: Record<string, Move>;
  spans: Record<string, Span>;
  scenes: Record<string, Span>;
  ends: number;
};
export type Anchor = { move?: string; word?: string; point: number; plus: number };

export const round = (n: number, places = 2) => Number(n.toFixed(places));
export const seconds = (n: number) => `${round(n)}s`;

const FIXED = /^\s*(-?\d+(?:\.\d+)?)s\s*$/;
const TIED =
  /^\s*([a-z][a-z0-9-]*)(?:\(([^)]+)\))?(?:\.(start|end)|@(\d+(?:\.\d+)?)%)\s*(?:([+-])\s*(\d+(?:\.\d+)?)s)?\s*$/;

/** `point` is 0 at the other move's start (or its word's) and 1 at its end. */
export function readWhen(when: When): Anchor {
  const fixed = FIXED.exec(when);
  if (fixed) return { point: 0, plus: Number(fixed[1]) };
  const tied = TIED.exec(when);
  if (!tied)
    throw new Error(
      `"${when}" is not a time. Write "1.5s", "fold.end + 0.2s", "zoom@40%" or "talk(hello).start".`,
    );
  const [, move, word, edge, percent, sign, amount] = tied;
  return {
    move,
    word,
    point: edge === "start" ? 0 : edge === "end" ? 1 : Number(percent) / 100,
    plus: amount ? Number(amount) * (sign === "-" ? -1 : 1) : 0,
  };
}

export function writeWhen({ move, word, point, plus }: Anchor): When {
  if (!move) return seconds(plus);
  const at = point === 0 ? ".start" : point === 1 ? ".end" : `@${round(point * 100)}%`;
  const gap = round(plus);
  const tail = gap ? ` ${gap < 0 ? "-" : "+"} ${Math.abs(gap)}s` : "";
  return `${move}${word ? `(${word})` : ""}${at}${tail}`;
}

/** How long each thing usually takes, in seconds at pace 1. A clip or a piece says its own. */
const USUAL: Partial<Record<Verb, number>> = {
  appear: 0.4,
  leave: 0.35,
  go: 0.7,
  become: 1,
  show: 0.4,
  quiet: 0.4,
  dim: 0.4,
  travel: 0.7,
  press: 0.2,
  swell: 0.5,
  zoom: 2.2,
  open: 0.7,
  fold: 0.55,
  unfold: 0.7,
  reframe: 0.6,
};

/** How long a move takes, or each of its pieces: what it says, or what its kind usually takes. */
export const lastsOf = (shot: Shot, move: Partial<Move>) =>
  move.lasts ?? (USUAL[move.does as Verb] ?? 0) * (shot.pace ?? 1);

/** From a move's first piece starting to its last piece ending. */
const length = (shot: Shot, move: Move, pieces: number) =>
  lastsOf(shot, move) + Math.max(0, pieces - 1) * (move.every ?? 0);

/** Every move's start and end. `pieces` says how many things a move shows in turn. */
export function solve(shot: Shot, pieces: (move: Move) => number = () => 1): Solved {
  const { moves, settles } = stage(shot);
  const names = Object.keys(shot.scenes ?? {});
  const spans: Record<string, Span> = {};
  const edges: Record<string, number> = {};
  const open: string[] = [];
  const time = (when: When): number => {
    const anchor = readWhen(when);
    if (!anchor.move) return anchor.plus;
    if (names.includes(anchor.move)) {
      const { point, plus, move } = anchor;
      if (point === 0) return edge(move, "start") + plus;
      if (point === 1) return edge(move, "end") + plus;
      const start = edge(move, "start");
      return start + (edge(move, "end") - start) * point + plus;
    }
    const other = span(anchor.move);
    if (anchor.word) {
      const said = moves[anchor.move].words?.[anchor.word];
      if (!said) throw new Error(`Nobody says "${anchor.word}" in ${anchor.move}.`);
      return other.start + said[0] + (said[1] - said[0]) * anchor.point + anchor.plus;
    }
    return other.start + (other.end - other.start) * anchor.point + anchor.plus;
  };
  /** A scene begins as the one before it ends, and ends when all has settled and held a while. */
  const edge = (name: string, which: "start" | "end"): number => {
    const key = `${name}.${which}`;
    if (edges[key] !== undefined) return edges[key];
    if (open.includes(key))
      throw new Error(`These wait on each other: ${[...open, key].join(" > ")}.`);
    open.push(key);
    const at = names.indexOf(name);
    const { ends } = shot.scenes?.[name] ?? {};
    let found: number;
    if (which === "start") found = at ? edge(names[at - 1], "end") : 0;
    else if (ends) found = time(ends);
    else {
      const settled = settles[name].map((id) => span(id).end);
      found = Math.max(edge(name, "start"), ...settled) + holdOf(shot, name);
    }
    open.pop();
    edges[key] = found;
    return found;
  };
  const span = (id: string): Span => {
    if (spans[id]) return spans[id];
    const move = moves[id];
    if (!move) throw new Error(`No move or scene is called "${id}".`);
    if (!shot.objects[move.object])
      throw new Error(`${id} moves "${move.object}", which is not in the shot.`);
    if (open.includes(id))
      throw new Error(`These wait on each other: ${[...open, id].join(" > ")}.`);
    open.push(id);
    const given = [move.start, move.end, move.lasts].filter((v) => v !== undefined).length;
    let found: Span;
    if (move.rides) {
      if (given) throw new Error(`${id} rides ${move.rides}, so it takes no time of its own.`);
      found = { ...span(move.rides) };
    } else {
      const usual = given === 1 && move.lasts === undefined && USUAL[move.does] !== undefined;
      if (given !== 2 && !usual)
        throw new Error(
          `${id} needs two of start, end and lasts, or one edge and the usual length.`,
        );
      const long = length(shot, move, pieces(move));
      const start = move.start === undefined ? time(move.end as When) - long : time(move.start);
      found = { start, end: move.end === undefined ? start + long : time(move.end) };
    }
    if (!(found.end > found.start)) throw new Error(`${id} would end before it starts.`);
    open.pop();
    spans[id] = found;
    return found;
  };
  const scenes = Object.fromEntries(
    names.map((name) => [name, { start: edge(name, "start"), end: edge(name, "end") }]),
  );
  for (const [name, { start, end }] of Object.entries(scenes))
    if (!(end > start)) throw new Error(`The scene "${name}" would end before it starts.`);
  for (const id of Object.keys(moves)) span(id);
  const ends = shot.ends ?? (names.length ? `${names.at(-1)}.end` : undefined);
  if (!ends) throw new Error('The shot does not say when it "ends".');
  // With scenes, moves apply in the order they happen, wherever they were written.
  const order = Object.keys(moves);
  if (names.length) order.sort((a, b) => spans[a].start - spans[b].start);
  return {
    moves: Object.fromEntries(order.map((id) => [id, moves[id]])),
    spans,
    scenes,
    ends: time(ends),
  };
}

/** A relationship as a person would say it. */
export function sayWhen(moves: Solved["moves"], when: When, verb = "Starts") {
  const { move, word, point, plus } = readWhen(when);
  if (!move) return `${verb} at ${seconds(plus)}`;
  const gap = round(plus);
  const mark = point === 0 ? "starts" : point === 1 ? "ends" : `is ${round(point * 100)}% done`;
  const lead = gap ? `${seconds(Math.abs(gap))} ${gap > 0 ? "after" : "before"}` : "when";
  const what = word ? `the word “${word}”` : `“${moves[move]?.name ?? move}”`;
  return `${verb} ${lead} ${what} ${mark}`;
}
