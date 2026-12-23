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

A move takes two of `start`, `end` and `lasts`; or `rides`, to run with another move.

## Objects

Any object can have `scale`, `style` (CSS, camelCase) and `pinned`: a part of another object
(`"panel.how"`) it rides, with `at` counted from that part's top left.

| `is` | What it takes |
| --- | --- |
| `text` | `says` (`\n` breaks a line), `size`, `style` |
| `box` | `size`, `style`. A plain shape, or a veil over what is drawn before it |
| `pointer` | `at` its start. It appears with its first `travel` |
| `app` | `capture`, a recording by name. `pad` is room around it. It has its own size, so set `scale` |
| `footage` | `clip`, `size`, `window` (the part of the picture shown), `cutout: true` for the person alone |
| `remotion` | `piece`, a composition's id; `props`; `size`. It fills the frame |

**Parts of a recording.** `parts` gives names to what moves aim at:
`{ "row": { "label": "row" }, "save": { "name": "Save" }, "day": { "kind": "day", "says": "Lisbon" } }`.
`label` is one you gave in `captures.json`, `name` is a part's own id (`vean parts <film>` lists them),
`kind` is `day`, `link`, `button`, `option` or `text`, and `says` finds the smallest part holding
those words. `paint` restyles a part by its name: `{ "row": { "backgroundColor": "#fff" } }`; `"*"` is
the whole recording. Hide a column with `{ "display": "none" }`.

**Cues for a Remotion piece.** `{ "when": "rent.end" }` anywhere in `props` becomes the composition's
own frame number at that moment.

## Moves

| `does` | What happens | It takes |
| --- | --- | --- |
| `appear`, `leave` | Fades, moving `by` pixels (24; 0 for a plain fade) | `by` |
| `go` | To another place or size | `at`, `scale` |
| `show` | Parts arrive in turn, `every` so many seconds, each for `lasts` | `part`, `every`, `how`: `rise`, `write`, `pop`, `fade` |
| `quiet` | Every other part of the same kind steps back | `part`, `by`: how visible they stay (0.3) |
| `swap` | Becomes another recording, in place. As many as you like, one after another | `capture` |
| `zoom` | The camera pushes in until a part fills something | `part`, `onto` |
| `open` | Grows out of a part, usually with `rides` on a `zoom` | `from` |
| `fold`, `unfold` | Folds into an object or a part, or comes back out of one | `to`, `from` |
| `dim` | Goes dark under what is drawn after it | |
| `swell` | A small pulse | `by` (0.05) |
| `travel` | The pointer goes to an object or a part | `to`, `offset` |
| `press` | The pointer clicks. Pair it with a `swap` at `press@50%` for what the click did | `to` |
| `play` | A clip or a composition runs | `cut`: seconds of a clip, frames of a piece; `hear`, `words` for a clip |
| `say` | A text's words arrive as they are said, with `rides` on the `play` that says them | |
| `reframe` | Footage moves to a box, showing another part of its picture | `into`, `window` |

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

`css` is the piece to keep. `labels` name what the page has no name for: `row 1`, `row 2`. Recordings
run together, each in its own browser. When one presses something the app *saves*, give each state a
later `turn`, or they overwrite one another. Put the app back as you found it in the last turn.

`vean capture <film> --start <url>` opens that address first, which can be a sign-in link.

## Things worth knowing

- A list that changes its order is recorded a row at a time, once for each order, with `go` for the
  row's new place and `swap` for its new contents. Read the places from the recordings.
- `vean check` finds clicks that miss, words that leave too soon, and things left outside the frame.
  It does not see `paint`, so a recording with hidden columns can be reported as too wide.
- Look at pictures, not only numbers: `vean look <film> out.png 1 2.5 4`.
