# Making a film

**Before you animate.** Most of a film is decided before anything moves.

1. Write down everything the request asks for, one line each.
2. Write the story as moments: what the viewer sees, and what they understand by the end of it. A
   list of features is not a story; a question, something at stake and an answer is.
3. Put each line from the first list beside the moment that shows it. Anything with no moment is
   missing. Anything seen once in passing, when the request gave it weight, is as good as missing.
4. Only then record the states the moments need, and write the moves.

Do the third step again when you think it is finished, from the exported film and not from memory.

# What a shot can say

## The file

```json
{
  "name": "Hello", "size": { "w": 1080, "h": 1920 }, "fps": 30, "background": "#fff",
  "ends": "end.end",
  "objects": { "<id>": { "is": "...", "at": { "x": 540, "y": 960 } } },
  "moves": { "<id>": { "name": "Card in", "object": "<id>", "does": "...", "start": "0s", "lasts": 0.6 } }
}
```

Later objects are drawn over earlier ones. `at` is an object's center, in the frame's pixels.
Moves apply in the order they are written. Ids are lower case, with dashes.

## Times

| | |
| --- | --- |
| `1.5s`, `-0.3s` | Seconds. A move that starts before 0 is already under way on the first frame |
| `fold.start`, `fold.end + 0.2s` | Another move's edge |
| `zoom@40%` | Partway through another move |
| `talk(hello).start` | A word, from the `words` of a `play` |

A move takes two of `start`, `end` and `lasts`. With only one edge it takes its usual length (a third of
a second to leave, one to `become`), times the film's `pace`: 0.8 is brisker, 1.3 calmer. Leave
`lasts` out unless a moment needs its own. Or it takes `rides`, to run with another move.

## Objects

`anchor: "top"` makes `at` the middle of its top edge, for something that changes height.

Any object can have `scale`, `style` (CSS, camelCase) and `pinned`: a part of another object
(`"panel.how"`) it rides, with `at` counted from that part's top left.

| `is` | What it takes |
| --- | --- |
| `text` | `says` (`\n` breaks a line), `size`, `style` |
| `box` | `size`, `style`. A plain shape, or a veil over what is drawn before it |
| `pointer` | `at` its start. It appears with its first `travel` |
| `app` | `capture`, a recording by name. `pad` is room around it. It has its own size, so set `scale` |
| `footage` | `clip`, `size`, `window` (the part of the picture shown), `cutout: true` for the person alone |
| `remotion` | `piece`, a composition's id; `props`; `size`. It fills the frame and needs no `at`. It is gone when its `play` ends, so end the film with it |

**Parts of a recording.** `parts` gives names to what moves aim at:
`{ "row": { "label": "row" }, "two": { "label": "row", "key": ["Oslo", "Kyoto"] }, "save": { "name": "Save" } }`.
`label` is one you gave in `captures.json`, `key` picks among its named ones by words in their names, `name` is a part's own id (`vean parts <film>` lists them),
`kind` is `day`, `link`, `button`, `option` or `text`, and `says` finds the smallest part holding
those words. `paint` restyles a part by its name: `{ "row": { "backgroundColor": "#fff" } }`; `"*"` is
the whole recording. Hide a column with `{ "display": "none" }`.

**Cues for a Remotion piece.** `{ "when": "rent.end" }` anywhere in `props` becomes the composition's
own frame number at that moment.

## Moves

| `does` | What happens | It takes |
| --- | --- | --- |
| `appear`, `leave` | Fades, and it can go and come back, moving `by` pixels (24; 0 for a plain fade) | `by` |
| `go` | To another place or size | `at`, `scale` |
| `show` | Parts arrive in turn, `every` so many seconds, each for `lasts` | `part`, `every`, `how`: `rise`, `write`, `pop`, `fade` |
| `quiet` | Every other part of the same label (or kind) steps back. `by: 1` brings them back | `part`, `by`: how visible they stay (0.3) |
| `become` | Turns into another recording of itself. What is in both travels to its new place, what changed about it changes, the rest arrives or leaves. As many as you like, one after another | `capture` |
| `zoom` | The camera pushes in until a part fills something | `part`, `onto` |
| `open` | Grows out of a part, usually with `rides` on a `zoom` | `from` |
| `fold`, `unfold` | Folds into an object or a part, or comes back out of one | `to`, `from` |
| `dim` | Goes dark under what is drawn after it | |
| `swell` | A small pulse | `by` (0.05) |
| `travel` | The pointer goes to an object or a part | `to`, `offset` |
| `press` | The pointer clicks. Pair it with a `become` at `press@50%` for what the click did | `to` |
| `play` | A clip or a composition runs | `cut`: seconds of a clip, frames of a piece; `hear`, `words` for a clip |
| `say` | A text's words arrive as they are said, with `rides` on the `play` that says them | |
| `reframe` | Footage moves to a box, showing another part of its picture | `into`, `window` |

## Fonts and colors

`style.css` in the film's folder is loaded with it. Recording an app also keeps its fonts, in
`files/fonts.css`. Import them there and a title can use the app's own face by name:

```css
@import url("/files/fonts.css");
:root { --ink: #14213d; --pointer: var(--ink); }
```

## Recording an app

`captures.json` names each recording:

```json
{
  "panel": {
    "from": "/settings?tab=plan", "css": "form.plan", "wide": 1280, "high": 900,
    "before": [{ "until": "form.plan" }, { "click": "button.more" }, { "wait": 0.5 }],
    "labels": { "row": "li", "note": "li p:last-child" },
    "turn": 1
  }
}
```

`css` is the piece to keep. `labels` name what the page has no name for: `row 1`, `row 2`. Before
recording, the mouse is taken off the page.

**Things that move about need names of their own.** With a `key`, where in it its name is, a row goes
by that name wherever it stands, and so does what it holds (`score: Oslo`). That is what lets one
recording `become` another:

```json
"labels": { "row": { "css": "tbody tr", "key": "td.city" }, "score": "td.score" }
```

**Several things, several states.** `pieces` keeps more than one thing from a page, each with its own
`css`, `labels` and `restyle`: CSS laid on the page for that piece alone, to drop columns or narrow a
table so it reads on a phone. Hide a column's `<col>` along with its cells, if the table has them, or
the widths move onto the wrong columns. When a state is one the app *saves*, give each a later `turn`, or they
overwrite one another; `press` clicks only what it finds, so it can say "if not already on". End with
a turn that puts the app back, with `"pieces": {}`.

```json
"weighed": {
  "from": "/cities", "turn": 2,
  "before": [{ "press": "#rent button[aria-pressed='false']" }, { "wait": 1 }],
  "pieces": {
    "table-weighed": { "css": "table", "labels": { "row": { "css": "tbody tr", "key": "td.city" } },
      "restyle": "th:nth-child(4), td:nth-child(4) { display: none !important }" }
  }
}
```

`vean capture <film> --start <url>` opens that address first, which can be a sign-in link.

## Things worth knowing

- Record a thing whole, once for each state, and let it `become` the next. If you are moving its rows
  yourself, they are missing a `key`.
- Two things that only resemble each other (a card for one program, a card for another) are two
  objects: let one leave as the other appears. `become` is for one thing in two states.
- Look in the middle of a change, not only before and after it.
- `vean check` finds clicks that miss, words that leave too soon, and things left outside the frame.
  It does not see `paint`, so a recording with hidden columns can be reported as too wide.
- Look at pictures, not only numbers: `vean look <film> out.png 1 2.5 4`.
