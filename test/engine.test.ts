import { expect, test } from "bun:test";
import { become } from "../src/become";
import { check } from "../src/check";
import { explain, place, shift, stretch } from "../src/edit";
import { lookAt, propsAt, solveWith } from "../src/looks";
import { Project } from "../src/project";
import type { Recording } from "../src/recording";
import type { Shot } from "../src/shot";
import { readWhen, solve, writeWhen } from "../src/time";

const project = new Project(`${import.meta.dir}/../examples/hello`);
const { shot } = await project.load();
const material = await project.material();
const solved = solveWith(shot, material);

test("a time reads back as it was written", () => {
  for (const when of ["1.5s", "fold.end + 0.2s", "zoom@40%", "talk(hello).start - 0.1s", "a.start"])
    expect(writeWhen(readWhen(when))).toBe(when);
  expect(() => readWhen("soon")).toThrow("is not a time");
});

test("slowing one move carries everything that waits on it, and nothing before it", () => {
  const { said, followed } = explain(shot, stretch(shot, "rows", 1), material);
  expect(said).toEqual(["“Orders in turn” now takes 1s, was 0.4s (slower)."]);
  expect(followed).toEqual(["Pointer arrives", "Press send"]);
});

test("moves that wait on each other are refused", () => {
  const loop = structuredClone(shot);
  loop.moves["title-in"].start = "send.end";
  expect(() => solveWith(loop, material)).toThrow("wait on each other");
});

test("a word is a time", () => {
  const spoken: Shot = {
    ...shot,
    ends: "talk(built).end + 1s",
    moves: {
      talk: {
        name: "Talk",
        object: "title",
        does: "play",
        start: "2s",
        lasts: 3,
        words: { built: [0.5, 0.9] },
      },
    },
  };
  expect(solve(spoken).ends).toBeCloseTo(3.9);
});

test("the pointer finds its part wherever the card is", () => {
  const over = (one: Shot) => {
    const now = solveWith(one, material);
    const looks = lookAt(one, now, material, now.spans.send.start);
    return {
      x: looks.pointer.rect.x - looks.orders.rect.x,
      y: looks.pointer.rect.y - looks.orders.rect.y,
    };
  };
  const moved = over(place(shot, "orders", { x: 500, y: 600 }));
  expect(moved.x).toBeCloseTo(over(shot).x);
  expect(moved.y).toBeCloseTo(over(shot).y);
});

test("a pinned thing rides the part it is pinned to", () => {
  const pinned = structuredClone(shot);
  pinned.objects.tag = {
    is: "box",
    pinned: "orders.first",
    at: { x: 0, y: 0 },
    size: { w: 10, h: 10 },
  };
  const looks = lookAt(pinned, solveWith(pinned, material), material, 3);
  expect(looks.tag.scale).toBeCloseTo(1.9);
  expect(looks.tag.rect.w).toBeCloseTo(19);
});

test("a composition is told its own frame for a moment on the timeline", () => {
  const film = structuredClone(shot);
  film.objects.map = {
    is: "remotion",
    piece: "Map",
    at: { x: 0, y: 0 },
    props: { steps: [{ at: { when: "play.start + 2s" } }] },
  };
  film.moves.play = { name: "Play", object: "map", does: "play", start: "1s", lasts: 4 };
  const props = propsAt(film, solveWith(film, material), material, "map", 30);
  expect(props).toEqual({ steps: [{ at: 60 }] });
});

test("the check says what a viewer would trip on", () => {
  expect(check(shot, solved, material)).toEqual([]);
  const early = shift(shot, "send", -0.5);
  const found = check(early, solveWith(early, material), material);
  expect(found.map((one) => one.say)).toEqual([
    "“Press send” presses while the pointer is still moving.",
  ]);
});

/** A list of named rows, one under another. */
const list = (...names: string[]): Recording => ({
  ...material.recordings.orders,
  size: { w: 100, h: 20 * names.length },
  parts: Object.fromEntries(
    names.map((key, i) => [
      `row: ${key}`,
      {
        x: 0,
        y: 20 * i,
        w: 100,
        h: 20,
        says: key,
        kind: "text",
        label: "row",
        nth: i,
        key,
        own: true,
      },
    ]),
  ),
});
const lists = {
  recordings: {
    before: list("mug", "lamp", "book"),
    after: list("book", "mug"),
    last: list("lamp", "book", "mug", "pen"),
  },
};
const ranked: Shot = {
  ...shot,
  ends: "4s",
  objects: {
    table: {
      is: "app",
      capture: "before",
      anchor: "top",
      at: { x: 50, y: 0 },
      parts: { mug: { label: "row", key: "mug" } },
    },
    pointer: { is: "pointer", at: { x: 0, y: 0 } },
  },
  moves: {
    one: { name: "One", object: "table", does: "become", capture: "after", start: "1s", lasts: 1 },
    two: { name: "Two", object: "table", does: "become", capture: "last", start: "3s", lasts: 0.5 },
  },
};

test("what is in both states travels, what is not arrives or leaves", () => {
  const { before, after, last } = lists.recordings;
  const { leaving, entering } = become(before, after, 0.5);
  const of = (from: Recording, name: string) => from.parts[`row: ${name}`];
  // Half way, both layers have the book in the same place.
  expect(of(before, "book").y + (leaving.get(of(before, "book"))?.dy ?? 0)).toBe(20);
  expect(of(after, "book").y + (entering.get(of(after, "book"))?.dy ?? 0)).toBe(20);
  expect(leaving.get(of(before, "lamp"))?.opacity).toBe(0);
  expect(become(after, last, 0.5).entering.get(of(last, "pen"))?.opacity).toBe(0);
});

test("a thing becomes one state after another, and is as tall as the state it is in", () => {
  const now = solveWith(ranked, lists);
  const at = (t: number) => lookAt(ranked, now, lists, t).table;
  expect(at(0.5).become).toBeUndefined();
  expect(at(2.5).become).toEqual({ from: undefined, to: "after", p: 1 });
  expect(at(3.9).become).toEqual({ from: "after", to: "last", p: 1 });
  expect([at(0.5), at(2.5), at(3.9)].map((look) => look.rect.h)).toEqual([60, 40, 80]);
  expect(at(3.9).rect.y).toBe(0);
});

test("the pointer finds a row by name wherever the ranking has put it", () => {
  const follows = structuredClone(ranked);
  follows.moves.reach = {
    name: "Reach",
    object: "pointer",
    does: "travel",
    to: "table.mug",
    start: "2s",
    lasts: 0.5,
  };
  const looks = lookAt(follows, solveWith(follows, lists), lists, 2.6);
  expect(looks.pointer.rect.y).toBeCloseTo(30);
});

test("a thing can go and come back", () => {
  const back = structuredClone(ranked);
  const move = (does: "appear" | "leave", start: string) => ({
    name: does,
    object: "table",
    does,
    start,
    by: 10,
  });
  back.moves = { in: move("appear", "0s"), out: move("leave", "1s"), again: move("appear", "2s") };
  const at = (t: number) => lookAt(back, solveWith(back, lists), lists, t).table;
  expect([0, 0.9, 1.9, 3].map((t) => at(t).opacity)).toEqual([0, 1, 0, 1]);
  expect(at(3).rect.y).toBeCloseTo(0);
});

test("a move with no length takes the usual one, at the film's pace", () => {
  const calm: Shot = {
    ...ranked,
    pace: 2,
    moves: { in: { name: "In", object: "table", does: "appear", start: "1s" } },
  };
  expect(solveWith(calm, lists).spans.in.end).toBeCloseTo(1.8);
});
