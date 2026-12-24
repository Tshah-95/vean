// Records part of a running app as elements and named parts instead of a picture: the stage draws
// it back as real type and shapes, sharp at any size, and any part can be aimed at, held back or
// restyled. captures.json says what to record, so the same recordings can be taken again.
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type Spot, type Tab, withChrome } from "./chrome";
import type { Project } from "./project";
import type { Element, Label, Recording } from "./recording";

type Piece = {
  css: string;
  /** Names for what the page has no name for: {"note": "li p"} makes "note 1", "note 2"... With a
   * key, {"row": {"css": "tr", "key": "a.name"}}, each goes by its own name wherever it is. */
  labels?: Record<string, Label>;
  /** CSS laid on the page for this one only: fewer columns, a narrower table. */
  restyle?: string;
};
/** What to record: the page, what to press first, and which part of it to keep. */
export type Wanted = Partial<Piece> & {
  from: string;
  /** Several things to keep from the page as it stands, by name, in place of one. None at all is a
   * page only visited, to put something back. */
  pieces?: Record<string, Piece>;
  wide?: number;
  high?: number;
  /** `press` is a click only where the selector finds something: a switch not yet on. Either can say
   * where on it: `at`. */
  before?: (
    | { click: string; at?: Spot }
    | { press: string; at?: Spot }
    | { until: string }
    | { wait: number }
  )[];
  /** Recordings that change what the app has saved take turns, lowest first; the rest of a turn
   * (none is turn 0) run together. */
  turn?: number;
};
type Taken = Omit<Recording, "from" | "taken" | "how"> & { fonts: { css: string; src: string }[] };

/** Runs in the page. Self-contained: it is sent there as text. */
function record(css: string, labels: Record<string, Label>): Taken {
  const root = document.querySelector(css);
  if (!root) throw new Error(`Nothing on the page matches ${css}`);
  const frame = root.getBoundingClientRect();
  // A bare element of each kind, so only the styles that differ from the browser's own are kept.
  const plain = document.createElement("iframe");
  document.body.append(plain);
  const blank = plain.contentDocument as Document;
  const usual: Record<string, Record<string, string>> = {};
  const usualFor = (tag: string) => {
    if (!usual[tag]) {
      const el = blank.createElement(tag);
      blank.body.append(el);
      const style = (plain.contentWindow as Window).getComputedStyle(el);
      usual[tag] = Object.fromEntries([...style].map((key) => [key, style.getPropertyValue(key)]));
      el.remove();
    }
    return usual[tag];
  };
  const inherited = new Set([
    "color",
    "font-family",
    "font-size",
    "font-weight",
    "font-style",
    "line-height",
    "letter-spacing",
    "text-align",
    "white-space-collapse",
    "text-wrap-mode",
    "font-variant-numeric",
    "font-feature-settings",
    "text-transform",
    "stroke",
    "stroke-width",
    "stroke-linecap",
    "stroke-linejoin",
    "fill",
  ]);
  // Another name for a side already kept, or something only a live page has.
  const skip =
    /^(column-rule|row-rule|tab-size|color-scheme|text-emphasis|-webkit-(?!line-clamp|box-orient)|(inline|block)-size|(min|max)-(inline|block)|(margin|padding|inset|border)-(inline|block)|border-(start|end)|transition|animation|cursor|pointer-events|user-select|perspective-origin|transform-origin|outline|caret|container|view-|scroll|overscroll|will-change|content-visibility|contain|touch-action|text-size-adjust|anchor|position-|interactivity)/;
  const styleOf = (style: CSSStyleDeclaration, tag: string, parent?: CSSStyleDeclaration) => {
    const own: Record<string, string> = {};
    const base = usualFor(tag);
    for (const key of style) {
      if (skip.test(key) || key.startsWith("--")) continue;
      const value = style.getPropertyValue(key);
      if (
        inherited.has(key) && parent
          ? value === parent.getPropertyValue(key) && value === base[key]
          : value === base[key]
      )
        continue;
      own[key] = value;
    }
    return own;
  };
  const words = (el: globalThis.Element) =>
    (el instanceof HTMLElement ? el.innerText : (el.textContent ?? "")).replace(/\s+/g, " ").trim();
  const parts: Recording["parts"] = {};
  const nameFor = (el: globalThis.Element) => {
    // A day is its cell; a link, button or heading is what it says.
    const date = el.querySelector(":scope > time[datetime]")?.getAttribute("datetime");
    if (date) return date;
    if (el.matches("a[title]")) return el.getAttribute("title");
    if (el.matches("a, button, h1, h2, h3, [role=option], [role=menuitem], [aria-label]"))
      return el.getAttribute("aria-label") ?? words(el);
    return null;
  };
  const cssOf = (label: string) => {
    const said = labels[label];
    return typeof said === "string" ? said : said.css;
  };
  const walk = (
    el: globalThis.Element,
    parent?: CSSStyleDeclaration,
    held?: string,
  ): Element | null => {
    const style = getComputedStyle(el);
    if (style.display === "none") return null;
    const kind = el.tagName.toLowerCase();
    // Drawn as plain boxes: what a tag means to a browser is already in its styles.
    const tag = el instanceof SVGElement || kind === "img" ? kind : "div";
    const box = el.getBoundingClientRect();
    const node: Element = {
      tag,
      style: styleOf(style, tag, parent),
      children: [],
    };
    const label = Object.keys(labels).find((one) => el.matches(cssOf(one)));
    const nth = label ? Object.values(parts).filter((part) => part.label === label).length : 0;
    const said = label ? labels[label] : undefined;
    const named = said && typeof said !== "string" ? el.querySelector(said.key) : undefined;
    // What a keyed thing holds goes by the thing's name too: the score of that row.
    const key = named ? words(named) : held;
    const name = label ? (key ? `${label}: ${key}` : `${label} ${nth + 1}`) : nameFor(el);
    if (name && box.width) {
      let id = name;
      for (let i = 2; parts[id]; i++) id = `${name} (${i})`;
      node.part = id;
      parts[id] = {
        x: box.x - frame.x,
        y: box.y - frame.y,
        w: box.width,
        h: box.height,
        says: words(el),
        ...(label ? { label, nth } : {}),
        ...(label && key ? { key, own: Boolean(named) } : {}),
        kind: el.matches("a")
          ? "link"
          : el.matches("[role=option], [role=menuitem]")
            ? "option"
            : el.matches("button")
              ? "button"
              : /^\d{4}-/.test(id)
                ? "day"
                : "text",
      };
    }
    if (el instanceof HTMLImageElement) node.src = el.currentSrc || el.src;
    if (el instanceof SVGElement) {
      node.attributes = Object.fromEntries(
        [...el.attributes]
          .filter((a) => !/^(class|style|on)/.test(a.name))
          .map((a) => [a.name, a.value]),
      );
    }
    for (const side of ["::before", "::after"] as const) {
      const pseudo = getComputedStyle(el, side);
      if (pseudo.content === "none" || pseudo.content === "normal") continue;
      const drawn = {
        tag: "span",
        style: styleOf(pseudo, "span", style),
        children: [JSON.parse(/^"/.test(pseudo.content) ? pseudo.content : '""')],
      };
      if (side === "::before") node.children.unshift(drawn);
      else node.children.push(drawn);
    }
    for (const child of el.childNodes) {
      if (child.nodeType === Node.TEXT_NODE) {
        const text = child.textContent ?? "";
        // A space alone between two words is theirs; a line break between tags is only the source's.
        if (text.trim()) node.children.push(text);
        else if (text && !text.includes("\n")) node.children.push(" ");
      }
      if (child instanceof globalThis.Element) {
        const drawn = walk(child, style, key);
        if (drawn) node.children.push(drawn);
      }
    }
    return node;
  };
  let ground = "rgb(255, 255, 255)";
  for (let el: globalThis.Element | null = root; el; el = el.parentElement) {
    const color = getComputedStyle(el).backgroundColor;
    if (!/^(transparent|rgba\(0, 0, 0, 0\))$/.test(color)) {
      ground = color;
      break;
    }
  }
  const tree = walk(root);
  // The faces its words are set in, as the page loads them; only the ones a Latin page needs.
  const families = new Set(
    [root, ...root.querySelectorAll("*")].map((el) =>
      getComputedStyle(el).fontFamily.split(",")[0].replace(/["']/g, "").trim(),
    ),
  );
  const fonts = [...document.styleSheets].flatMap((sheet) => {
    let rules: CSSRule[] = [];
    try {
      rules = [...sheet.cssRules];
    } catch {
      // Another site's stylesheet keeps its rules to itself.
    }
    return rules.flatMap((rule) => {
      if (!(rule instanceof CSSFontFaceRule)) return [];
      const get = (key: string) => rule.style.getPropertyValue(key);
      const family = get("font-family").replace(/["']/g, "");
      const url = /url\("?([^")]+)"?\)/.exec(get("src"))?.[1];
      const range = get("unicode-range");
      if (!url || !families.has(family) || (range && !/U\+0+(-|,|$)/i.test(range))) return [];
      const css = `@font-face { font-family: "${family}"; font-style: ${get("font-style") || "normal"}; font-weight: ${get("font-weight") || "400"}; src: @src; }`;
      return [{ css, src: new URL(url, sheet.href ?? location.href).href }];
    });
  });
  plain.remove();
  if (!tree) throw new Error(`${css} is hidden`);
  return {
    at: { x: frame.x, y: frame.y },
    size: { w: frame.width, h: frame.height },
    ground,
    tree,
    parts,
    fonts,
  };
}

/** Keeps a file the page uses beside the recordings, so a film draws with no network. */
async function keep(project: Project, url: string) {
  if (!/^https?:/.test(url)) return url;
  const answer = await fetch(url).catch(() => null);
  if (!answer?.ok) return url;
  const bytes = new Uint8Array(await answer.arrayBuffer());
  const ending = /\.(\w{2,5})(?:[?#]|$)/.exec(new URL(url).pathname)?.[1] ?? "bin";
  const name = `${createHash("sha256").update(bytes).digest("hex").slice(0, 16)}.${ending}`;
  await writeFile(project.path("files", name), bytes);
  return `/files/${name}`;
}

const found = (css: string) =>
  `document.readyState === "complete" && Boolean(document.querySelector(${JSON.stringify(css)}))`;

async function visit(tab: Tab, wanted: Wanted, origin: string) {
  await tab.open(new URL(wanted.from, origin).toString());
  for (const step of wanted.before ?? []) {
    if ("wait" in step) await Bun.sleep(step.wait * 1000);
    else if ("press" in step) {
      if (await tab.run<boolean>(found(step.press))) await tab.click(step.press, step.at);
    } else {
      const css = "click" in step ? step.click : step.until;
      await tab.until(found(css), css, 30);
      if ("click" in step) await tab.click(css, step.at);
    }
  }
}

async function take(project: Project, tab: Tab, name: string, wanted: Wanted, piece: Piece) {
  await tab.until(found(piece.css), piece.css, 30);
  await tab.away();
  const restyle = JSON.stringify(piece.restyle ?? "");
  await tab.run(
    `(() => { document.getElementById("vean-restyle")?.remove(); const s = document.createElement("style"); s.id = "vean-restyle"; s.textContent = ${restyle}; document.head.append(s); })()`,
  );
  // Pictures below the fold load lazily; everything is asked for, then waited for.
  await tab.run(
    `(async () => { for (const i of document.images) i.loading = "eager"; await document.fonts.ready; await Promise.all([...document.images].map((i) => i.decode().catch(() => {}))); })()`,
  );
  await Bun.sleep(500);
  // An app can draw the thing over again while all that settles.
  await tab.until(found(piece.css), piece.css, 30);
  const labels = piece.labels ?? {};
  const { fonts, ...taken } = await tab.run<Taken>(
    `(${record.toString()})(${JSON.stringify(piece.css)}, ${JSON.stringify(labels)})`,
  );
  const pictures: Element[] = [];
  const collect = (node: Element | string) => {
    if (typeof node === "string") return;
    if (node.src) pictures.push(node);
    node.children.forEach(collect);
  };
  collect(taken.tree);
  await Promise.all(
    pictures.map(async (node) => {
      node.src = await keep(project, node.src ?? "");
    }),
  );
  const faces = await Promise.all(
    fonts.map(async ({ css, src }) => css.replace("@src", `url("${await keep(project, src)}")`)),
  );
  const recording: Recording = {
    from: wanted.from,
    taken: new Date().toISOString(),
    how: { css: piece.css, wide: wanted.wide ?? 1240, labels, restyle: piece.restyle },
    ...taken,
  };
  await writeFile(project.path("captures", `${name}.json`), `${JSON.stringify(recording)}\n`);
  await writeFile(project.path("captures", `${name}.png`), await tab.picture());
  return { name, recording, faces };
}

/** Takes the recordings in captures.json, or just the ones named. */
export async function capture(project: Project, names: string[], start: string) {
  const all: Record<string, Wanted> = JSON.parse(
    await readFile(project.path("captures.json"), "utf8"),
  );
  const chosen = names.length ? names : Object.keys(all);
  for (const folder of ["captures", "files"])
    await mkdir(project.path(folder), { recursive: true });
  const one = (name: string) => {
    const wanted = all[name];
    if (!wanted) throw new Error(`captures.json has no "${name}".`);
    return withChrome({ w: wanted.wide ?? 1240, h: wanted.high ?? 1400 }, async (newTab) => {
      const tab = await newTab();
      await tab.open(start);
      await tab.until(
        `document.readyState === "complete" && location.origin !== "null"`,
        start,
        30,
      );
      await Bun.sleep(1500);
      await visit(tab, wanted, await tab.run<string>("location.origin")).catch(async (error) => {
        // What was there instead says more than what was not.
        const seen = join(tmpdir(), `vean-${name}.png`);
        await writeFile(seen, await tab.picture());
        throw new Error(`${name}: ${error.message} The page as it stood: ${seen}`);
      });
      const pieces = wanted.pieces ?? { [name]: wanted as Piece };
      const kept: Awaited<ReturnType<typeof take>>[] = [];
      for (const [id, piece] of Object.entries(pieces))
        kept.push(await take(project, tab, id, wanted, piece));
      return kept;
    });
  };
  const turns = [...new Set(chosen.map((name) => all[name]?.turn ?? 0))].sort((a, b) => a - b);
  const taken: Awaited<ReturnType<typeof take>>[] = [];
  for (const turn of turns)
    taken.push(
      ...(
        await Promise.all(chosen.filter((name) => (all[name]?.turn ?? 0) === turn).map(one))
      ).flat(),
    );
  const known = project.path("files", "fonts.css");
  const had = existsSync(known) ? (await readFile(known, "utf8")).split("\n\n") : [];
  const faces = new Set(
    [...had, ...taken.flatMap((one) => one.faces)].filter((face) => face.trim()),
  );
  await writeFile(known, `${[...faces].join("\n\n")}\n`);
  return taken;
}
