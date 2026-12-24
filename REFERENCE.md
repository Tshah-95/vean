# Making a film

**Before you animate.** Most of a film is decided before anything moves.

1. Write down everything the request asks for, one line each.
2. Write the story as moments: what the viewer sees, and what they understand by the end of it. A
   list of features is not a story; a question, something at stake and an answer is.
3. Put each line from the first list beside the moment that shows it. Anything with no moment is
   missing. Anything seen once in passing, when the request gave it weight, is as good as missing.
4. Only then record the states the moments need, and write each moment as a scene.

Do the third step again when you think it is finished, from the exported film and not from memory.

# What a shot can say

## The file

```json
{
  "name": "Hello", "size": { "w": 1080, "h": 1920 }, "fps": 30, "background": "#fff",
  "styles": { "<name>": { "is": "...", "style": {} } },
  "objects": { "<id>": { "is": "...", "at": { "x": 540, "y": 960 } } },
  "scenes": { "<id>": { "on": { "<object>": {} } } },
  "moves": { "<id>": { "name": "Card in", "object": "<id>", "does": "...", "start": "0s", "lasts": 0.6 } }
}
```

Later objects are drawn over earlier ones. `at` is an object's center, in the frame's pixels.
Ids are lower case, with dashes. `styles` and `scenes` can be left out. A film with no scenes needs an `ends`, and its moves apply in the
order they are written; with scenes, it ends with the last one, and moves apply as they happen.

## Scenes

Start here. A scene lists everything on screen, and VEAN works out what has to come, go or change
to get there from the one before.

```json
"scenes": {
  "ask":    { "on": { "question": {} } },
  "cities": { "on": { "table": { "shows": "rows", "every": 0.05 }, "wants": {} } },
  "rent":   { "press": "wants.rent",
              "on": { "wants": "wants-rent", "table": { "capture": "by-rent", "only": "oslo" } } },
  "answer": { "on": { "question": {}, "table": { "at": { "x": 540, "y": 900 } } }, "holds": 2 }
}
```

| In a scene | |
| --- | --- |
| `on` | Every object on screen, but for the pointer. Leave one out and it goes |
| `press` | The part the pointer presses to bring the scene about. The pointer comes for it and goes after. What was pressed changes at once, and the rest follows |
| `holds` | Seconds it stays once everything is in place. Left out, long enough to read its new words, and about a second at least, by the film's `pace` |
| `ends` | A time instead of `holds`, such as the end of a clip: `"talk.end"` |

| About a thing in a scene | |
| --- | --- |
| `{}` | As it last was |
| `"by-rent"` | The recording it is in. The same as `{ "capture": "by-rent" }` |
| `capture`, `at`, `scale` | Its recording, place and size. It keeps them until a scene says otherwise |
| `size` | A box's `{ "w", "h" }`, kept the same way, so a panel can grow into the next scene |
| `only`, `others` | The part looked at, and how visible the others stay (0.3). For this scene alone |
| `shows`, `every`, `how` | A part that arrives in turn |

The first scene is already there on the first frame. After that, things that go are gone before new
ones come; if nothing goes, new ones come while the rest is changing. What changed about a thing
while it was away is already so when it comes back. A Remotion piece plays from when it arrives.

**Changing what a scene does.** Its moves have names: `vean show` lists them, `<scene>-<object>-`
and then `in`, `out`, `turn`, `go`, `show`, `only`, `all` or `play`. Say what is different about one
under `moves`, and the rest of it stays:

```json
"moves": {
  "rent-table-turn": { "lasts": 1.6 },
  "score-card-in": { "does": "open", "from": "table.oslo" }
}
```

A scene's name is also a time: `rent.start`, `rent@50%`. Use `moves` for whatever scenes do not say:
footage playing, a camera pushing in, a pulse.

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

Any object can have `scale`, `style` (CSS, camelCase), `backdrop` (below) and `pinned`: a part of another object
(`"panel.how"`) it rides, with `at` counted from that part's top left.

| `is` | What it takes |
| --- | --- |
| `text` | `says` (`\n` breaks a line), `size`, `style` |
| `box` | `size`, `style`. A plain shape, or a veil over what is drawn before it |
| `pointer` | `at` its start. It appears with its first `travel` |
| `app` | `capture`, a recording by name. `pad` is room around it. It has its own size, so set `scale` |
| `footage` | `clip`, `size`, `window` (the part of the picture shown), `cutout: true` for the person alone |
| `remotion` | `piece`, a composition's id; `props`; `size`. It fills the frame and needs no `at`. It is gone when its `play` ends, so end the film with it |

**Styles.** What several objects share is said once, under `styles`, and an object `like` one says only
what is its own:

```json
"styles": {
  "title": { "is": "text", "at": { "x": 540, "y": 200 }, "size": { "w": 960, "h": 220 },
             "style": { "font": "600 92px/1.08 Inter", "textAlign": "center" } }
},
"objects": {
  "ask":  { "like": "title", "says": "Where would you live?" },
  "rent": { "like": "title", "says": "Rent you can pay", "style": { "color": "crimson" } }
}
```

A style can hold anything an object can. `style` adds to the style's CSS; anything else replaces what
the style says. Change the style and everything like it follows: `vean set <film> title.at.y 240`.

**Words over a picture need a backdrop.** Give the words the box they are on, and scenes keep the two in
order: the box is there before the words come and until they have gone, so they are never seen over
what it covers.

```json
"styles": { "title": { "is": "text", "backdrop": "band", "at": { "x": 540, "y": 290 } } },
"objects": {
  "map":  { "is": "remotion", "piece": "Map" },
  "band": { "is": "box", "anchor": "top", "at": { "x": 540, "y": 0 }, "size": { "w": 1080, "h": 580 },
            "style": { "backgroundColor": "#fff" } },
  "ask":  { "like": "title", "says": "Where would you live?" },
  "rent": { "like": "title", "says": "Rent you can pay" }
}
```

A scene lists the words and not the box, which comes along. While one title follows another on it, the
box stays. To change its size on the way, list it: `"rent": { "on": { "map": {}, "band": { "size": { "w": 1080, "h": 1920 } }, "rent": {} } }`.
Several things can be on one box, recordings too, and it is drawn under all of them wherever it is
written.

**Parts of a recording.** `parts` gives names to what moves aim at:
`{ "row": { "label": "row" }, "two": { "label": "row", "key": ["Oslo", "Kyoto"] }, "save": { "name": "Save" } }`.
`label` is one you gave in `captures.json`, `key` picks among its named ones by words in their names, `name` is a part's own id (`vean parts <film>` lists them),
`kind` is `day`, `link`, `button`, `option` or `text`, and `says` finds the smallest part holding
those words. `paint` restyles a part by its name: `{ "row": { "backgroundColor": "#fff" } }`; `"*"` is
the whole recording. Hide a column with `{ "display": "none" }`.

**Aiming at a place inside a piece.** What a Remotion piece or a clip draws has no named parts, so name
a point on it, from its top left: `"parts": { "spot": { "at": { "x": 560, "y": 860 } } }`. Then `press`
`"map.spot"`, or `open` a card `from` it.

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

`before` is what to do on the page first, in order: `click` (a selector; it presses the middle of what
it finds, and stops if there is nothing), `press` (the same, but goes on without it), `until` (wait
for a selector) and `wait` (seconds). `css` is the piece to keep. `labels` name what the page has no name for: `row 1`, `row 2`. Before
recording, the mouse is taken off the page.

**Clicking a point.** A map or a drawing is one element, so say where on it with `at`:
`{ "click": "canvas", "at": { "x": 312, "y": 480 } }`, in pixels from its top left. On a MapLibre or Mapbox
map it can be a place, wherever the map happens to be looking:
`{ "click": ".maplibregl-map", "at": { "lng": -78.93, "lat": 36.0 } }`. For that the page has to announce
its map, once it is up, with any event that carries it:
`element.dispatchEvent(new CustomEvent("map-ready", { detail: map }))`. If something else is in front of
the point, or it is out of view, the recording stops and says so, with a picture of the page.

**Things that move about need names of their own.** With a `key`, where in it its name is, a row goes
by that name wherever it stands, and so does what it holds (`score: Oslo`). Only a part with a `key` of
its own travels: a label without one stays where it was, and new rows would cover it. That is what lets one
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

- Writing the same `style`, `at` or `size` a second time is the moment to name it under `styles`.
- Record a thing whole, once for each state, and let it `become` the next. If you are moving its rows
  yourself, they are missing a `key`.
- Two things that only resemble each other (a card for one program, a card for another) are two
  objects: let one leave as the other appears. `become` is for one thing in two states.
- Look in the middle of a change, not only before and after it.
- `vean check` finds clicks that miss, words that leave too soon, and things left outside the frame.
  It does not see `paint`, so a recording with hidden columns can be reported as too wide.
- Look at pictures, not only numbers: `vean look <film> out.png` is every scene as it settles, and
  `vean look <film> out.png 2.5 rent@40%` is what happens in between.
