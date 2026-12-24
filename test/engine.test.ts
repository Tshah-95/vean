import { expect, test } from "bun:test";
import { become } from "../src/become";
import { check } from "../src/check";
import { explain, hold, place, shift, stretch } from "../src/edit";
import { lookAt, propsAt, solveWith } from "../src/looks";
import { Project } from "../src/project";
import type { Recording } from "../src/recording";
import type { Shot } from "../src/shot";
import { things } from "../src/styles";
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
  const { said, followed } = explain(shot, stretch(shot, solved.moves, "rows", 1), material);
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
  const early = shift(shot, solved.moves, "send", -0.5);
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

/** The ranking told as scenes: words, the ranking, a press that changes it, words, the ranking. */
const told: Shot = {
  ...ranked,
  ends: undefined,
  objects: {
    ...ranked.objects,
    ask: { is: "text", says: "Which mug?", at: { x: 50, y: 50 }, size: { w: 100, h: 20 } },
  },
  scenes: {
    ask: { on: { ask: {} }, holds: 1 },
    first: { on: { table: { shows: "mug" } }, holds: 1 },
    pressed: { press: "table.mug", on: { table: { capture: "after", only: "mug" } }, holds: 1 },
    wait: { on: { ask: {} }, holds: 1 },
    last: { on: { table: { capture: "last", at: { x: 50, y: 40 } } }, holds: 1 },
  },
  moves: {},
};
const toldNow = solveWith(told, lists);
const during = (t: number) => lookAt(told, toldNow, lists, t);

test("a scene shows what it lists and nothing else, from the first frame", () => {
  const on = (t: number) =>
    Object.entries(during(t)).flatMap(([id, look]) => (look.opacity > 0.01 ? [id] : []));
  expect(on(0)).toEqual(["ask"]);
  const settled = Object.values(toldNow.scenes).map(({ end }) => on(end - 0.4));
  expect(settled).toEqual([["ask"], ["table"], ["table"], ["ask"], ["table"]]);
  expect(toldNow.ends).toBe(toldNow.scenes.last.end);
});

test("a pressed thing answers under a pointer that can be seen, then the pointer goes", () => {
  const press = toldNow.spans["pressed-pointer-press"];
  expect(during(press.start).pointer.opacity).toBe(1);
  expect(during(press.start).table.become).toBeUndefined();
  expect(during(press.end + 0.3).table.become?.to).toBe("after");
  expect(during(toldNow.scenes.wait.end - 0.1).pointer.opacity).toBe(0);
});

test("what changed while it was away is changed when it comes back", () => {
  const { table } = during(toldNow.scenes.last.end - 0.1);
  expect(table.become).toEqual({ from: "after", to: "last", p: 1 });
  expect(table.rect.y).toBeCloseTo(40);
  // Looked at in one scene only.
  expect(table.quiet?.now.to).toBe(1);
  const back = toldNow.spans["last-table-in"].start;
  expect(toldNow.spans["last-table-turn"].end).toBeLessThanOrEqual(back);
  expect(check(told, toldNow, lists).filter(({ say }) => say.includes("table turns"))).toEqual([]);
});

test("words stay long enough to read, and longer words longer", () => {
  const words = (says: string) => {
    const one = structuredClone(told);
    one.scenes = { ask: { on: { ask: {} } } };
    one.objects.ask.says = says;
    return solveWith(one, lists).ends;
  };
  expect(words("Which?")).toBeCloseTo(1.1);
  expect(words("one two three four five six seven eight nine ten")).toBeCloseTo(1.82);
});

test("a scene's own move can be changed by name, and holding longer carries the rest", () => {
  const slow = stretch(told, toldNow.moves, "last-table-in", 2);
  expect(slow.moves).toEqual({ "last-table-in": { lasts: 2 } });
  expect(solveWith(slow, lists).ends).toBeCloseTo(toldNow.ends + 1.6);
  const { said, followed } = explain(told, hold(told, "ask", 2), lists);
  expect(said).toEqual(["“ask” now holds 2s, was 1s."]);
  expect(followed).toEqual(
    ["first", "pressed", "wait", "last"].map((name) => `the scene “${name}”`),
  );
  expect(explain(told, { ...told, pace: 0.8 }, lists).said).toEqual([
    "The film's pace is now 0.8, was 1.",
  ]);
  const stray = { ...told, moves: { "gone-table-in": { lasts: 2 } } };
  expect(() => solveWith(stray, lists)).toThrow("changes a move that no scene makes");
});

test("dragging a thing changes the scene that put it there", () => {
  const dragged = place(told, "table", { x: 60, y: 45 }, "last");
  expect(dragged.scenes?.last.on.table).toEqual({ capture: "last", at: { x: 60, y: 45 } });
  expect(place(told, "table", { x: 60, y: 45 }, "first").objects.table.at).toEqual({
    x: 60,
    y: 45,
  });
});

test("the check finds a press by a pointer nobody can see", () => {
  const move = (does: "leave" | "travel" | "press", start: string) => ({
    name: does,
    object: "pointer",
    does,
    start,
    ...(does === "leave" ? {} : { to: "table.mug" }),
  });
  const unseen: Shot = {
    ...ranked,
    moves: {
      one: move("travel", "0s"),
      out: move("leave", "one.end"),
      two: move("travel", "out.end"),
      press: move("press", "two.end + 0.1s"),
    },
  };
  const found = check(unseen, solveWith(unseen, lists), lists).map(({ say }) => say);
  expect(found.some((say) => say.includes("nobody can see"))).toBe(true);
});

test("the scenes in the reference work as written", async () => {
  const text = await Bun.file(`${import.meta.dir}/../REFERENCE.md`).text();
  const block = text.slice(text.indexOf('"scenes": {\n  "ask"')).split("```")[0];
  const from = (...names: string[]) => ({ ...lists.recordings.before, ...list(...names) });
  const states = {
    recordings: {
      table: from("oslo", "kyoto"),
      "by-rent": from("kyoto", "oslo"),
      wants: from("rent"),
      "wants-rent": from("rent"),
    },
  };
  const app = (capture: string, part: string, key?: string) => ({
    is: "app" as const,
    capture,
    at: { x: 540, y: 500 },
    parts: { rows: { label: "row" }, [part]: { label: "row", key } },
  });
  const film: Shot = {
    ...told,
    ...JSON.parse(`{${block}}`),
    objects: {
      question: { is: "text", says: "Where?", at: { x: 540, y: 200 }, size: { w: 500, h: 100 } },
      table: app("table", "oslo", "oslo"),
      wants: app("wants", "rent", "rent"),
      pointer: { is: "pointer", at: { x: 900, y: 900 } },
    },
    moves: { "rent-table-turn": { lasts: 1.6 } },
  };
  const now = solveWith(film, states);
  const { start, end } = now.spans["rent-table-turn"];
  expect(end - start).toBeCloseTo(1.6);
  const looks = lookAt(film, now, states, now.ends);
  expect([looks.question.opacity, looks.table.opacity, looks.wants.opacity]).toEqual([1, 1, 0]);
  expect(looks.table.rect.y + looks.table.rect.h / 2).toBeCloseTo(900);
});

test("a press that brings the last scene is let go of, and a scene can place what it opens on", () => {
  const short = structuredClone(told);
  const { first, pressed } = told.scenes as NonNullable<Shot["scenes"]>;
  first.on = { table: { at: { x: 60, y: 10 } } };
  short.scenes = { first, pressed };
  const now = solveWith(short, lists);
  expect(lookAt(short, now, lists, now.ends).pointer.opacity).toBe(0);
  expect(lookAt(short, now, lists, 0).table.rect.y).toBeCloseTo(10);
  expect(check(short, now, lists).filter(({ say }) => say.includes("jump"))).toEqual([]);
});

/** Two titles and an odd one out, sharing a style. */
const styled: Shot = {
  ...shot,
  ends: "1s",
  styles: {
    heading: {
      is: "text",
      at: { x: 100, y: 50 },
      size: { w: 100, h: 20 },
      style: { font: "600 90px Inter", color: "navy" },
    },
  },
  objects: {
    one: { like: "heading", says: "One" },
    two: { like: "heading", says: "Two", at: { x: 100, y: 80 }, style: { fontSize: 60 } },
  },
  moves: {},
};

test("an object like a style is the style and what it says itself", () => {
  const { one, two } = things(styled);
  expect(one).toEqual({
    ...styled.styles?.heading,
    is: "text",
    at: { x: 100, y: 50 },
    says: "One",
  });
  expect(two.at).toEqual({ x: 100, y: 80 });
  expect(Object.entries(two.style ?? {})).toEqual([
    ["font", "600 90px Inter"],
    ["color", "navy"],
    ["fontSize", 60],
  ]);
  const wrong = { ...styled, objects: { one: { like: "headin", says: "One" } } };
  expect(() => things(wrong)).toThrow('"one" is like "headin", but the styles are: heading.');
});

test("changing a style is one change, and what is like it follows", () => {
  const next = structuredClone(styled);
  Object.assign(next.styles?.heading.style ?? {}, { color: "red" });
  const { said, followed } = explain(styled, next, material);
  expect(said).toEqual(
    ["heading: color is now “red”, was “navy”."].map((s) => s.replace(/[“”]/g, '"')),
  );
  expect(followed).toEqual(["one", "two"]);
  expect(things(next).one.style?.color).toBe("red");
  const lower = structuredClone(styled);
  Object.assign(lower.styles?.heading ?? {}, { at: { x: 100, y: 60 } });
  expect(explain(styled, lower, material).followed).toEqual(["one"]);
});

test("dragging one title leaves the others, and it can go back to its style", () => {
  const moved = place(styled, "one", { x: 130, y: 50 });
  expect(things(moved).two).toEqual(things(styled).two);
  expect(explain(styled, moved, material).said).toEqual(["Moved one 30 px right, to (130, 50)."]);
  expect(explain(moved, styled, material).said).toEqual(["Moved one 30 px left, to (100, 50)."]);
  const same = place(styled, "one", { x: 100, y: 50 });
  expect(explain(same, styled, material).said).toEqual(["one: at is as “heading” has it."]);
});

/** Words on a panel over a picture, written the wrong way round: the panel last. */
const covered: Shot = {
  ...ranked,
  ends: undefined,
  styles: {
    title: { is: "text", backdrop: "band", at: { x: 50, y: 10 }, size: { w: 100, h: 20 } },
  },
  objects: {
    table: ranked.objects.table,
    ask: { like: "title", says: "Which?" },
    more: { like: "title", says: "Why?" },
    band: { is: "box", anchor: "top", at: { x: 50, y: 0 }, size: { w: 100, h: 20 } },
  },
  scenes: {
    bare: { on: { table: {} }, holds: 1 },
    ask: { on: { table: {}, ask: {} }, holds: 1 },
    more: { on: { table: {}, more: {} }, holds: 1 },
    big: { on: { table: {}, band: { size: { w: 100, h: 80 } }, ask: {} }, holds: 1 },
    gone: { on: { table: {} }, holds: 1 },
  },
  moves: {},
};

test("words are never seen without the backdrop they are on", () => {
  expect(Object.keys(things(covered))).toEqual(["table", "band", "ask", "more"]);
  const now = solveWith(covered, lists);
  let least = 1;
  for (let t = 0; t < now.ends; t += 1 / 30) {
    const { ask, more, band } = lookAt(covered, now, lists, t);
    const words = Math.max(ask.opacity, more.opacity);
    if (words > 0.35) least = Math.min(least, band.opacity);
    // Under words, or between two titles, it does not move or fade.
    if (t > now.scenes.more.start && t < now.scenes.more.end) expect(band.opacity).toBe(1);
    expect(band.rect.y).toBe(0);
  }
  expect(least).toBeGreaterThan(0.95);
  const at = (name: string) => lookAt(covered, now, lists, now.scenes[name].end - 0.1).band;
  expect(["bare", "ask", "more", "big", "gone"].map((name) => at(name).opacity)).toEqual([
    0, 1, 1, 1, 0,
  ]);
  expect([at("more").rect.h, at("big").rect.h]).toEqual([20, 80]);
});

test("a backdrop has to be there, and only a box changes size", () => {
  const lost = structuredClone(covered);
  delete lost.objects.band;
  expect(() => things(lost)).toThrow('"ask" is on "band", which is not in the shot.');
  const wide = structuredClone(covered);
  Object.assign(wide.scenes?.bare.on ?? {}, { table: { size: { w: 1, h: 1 } } });
  expect(() => solveWith(wide, lists)).toThrow("only a box can change");
});

test("a point on a thing with no parts can be named and pressed", () => {
  const film = structuredClone(ranked);
  film.objects.map = {
    is: "box",
    at: { x: 100, y: 100 },
    size: { w: 100, h: 100 },
    scale: 2,
    parts: { spot: { at: { x: 30, y: 40 } } },
  };
  film.moves = {
    reach: { object: "pointer", name: "Reach", does: "travel", to: "map.spot", start: "0s" },
  };
  const { rect } = lookAt(film, solveWith(film, lists), lists, 2).pointer;
  expect([rect.x, rect.y]).toEqual([60, 80]);
});
