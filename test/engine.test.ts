import { expect, test } from "bun:test";
import { check } from "../src/check";
import { explain, place, shift, stretch } from "../src/edit";
import { lookAt, propsAt, solveWith } from "../src/looks";
import { Project } from "../src/project";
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

test("a thing can become one recording and then another", () => {
  const twice = structuredClone(shot);
  const swap = (capture: string, start: string) =>
    ({ name: capture, object: "orders", does: "swap", capture, start, lasts: 0.2 }) as const;
  twice.moves.one = swap("sent", "1s");
  twice.moves.two = swap("done", "3s");
  const at = (t: number) => lookAt(twice, solveWith(twice, material), material, t).orders.swap;
  expect(at(0.5)).toBeUndefined();
  expect(at(2)).toEqual({ from: undefined, capture: "sent", p: 1 });
  expect(at(4)).toEqual({ from: "sent", capture: "done", p: 1 });
});
