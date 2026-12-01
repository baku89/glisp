# Metadata

`^{...}` before an expression says something of it. The record uses `key: value`. It changes no value (only `default` matters to the language), and a canvas reads the keys below.

```glisp
w = ^{label: "Width" min: 0 max: 100 suffix: "px"} 40
```

Rules:

- One `^{...}` per expression: `^{a: 1} ^{b: 2} x` is a syntax error, write `^{a: 1 b: 2} x`.
- It goes after `=` and before `@`, `#_` and a coercion: `w = ^{canvas-at: [0 0]} ^Length 14`.
- On a function's definition, it says something of every call: `f = ^{label: "F"} (=> ...)`.
- On a type, `(: number min: 0)` says it of the values of the type, and a slot of that type shows it for whatever is put there.

The `set_meta` tool adds keys at a tool path without rewriting the expression: `set_meta path: "binding:w" meta: "{min: 0 max: 100}"`. A key given `()` is removed.

## How something is called and shown

| Key | On | Meaning |
|---|---|---|
| `label` | anything | What an editor calls it. A call is shown by the `label` on its function's definition. |
| `doc` | function, type, parameter type | What it is for. A word in backticks that names a parameter stands for that parameter. |
| `icon` | function, type, value | An icon by name, as the host names icons (Iconify names such as `"ph:circle"`). |
| `aliases` | function | Other words quick-add finds it by: `^{aliases: ["pill" "capsule"]}`. Not names that can be called. |
| `params` | function | Labels for parameters: `^{params: {w: "Width" h: {label: "Height" doc: "..."}}}`. Or put `label` on a parameter's type: `(w: (: Length label: "Width"))`. |

## Numbers

| Key | Meaning |
|---|---|
| `min`, `max` | What a widget keeps the number within. They do not limit the value itself. |
| `softMin`, `softMax` | Where a slider goes from and to, which typing or dragging can go past. |
| `step` | How much a step is. |
| `prefix`, `suffix` | Shown around it: `^{suffix: "%"} 50`. |
| `scale` | How many times its value it is shown as: `^{min: 0 max: 1 scale: 100 suffix: "%"} 0.5` shows `50%`. |
| `proportional` | On a vector of numbers: changing one keeps the ratio of the others. |
| `default` | On a type: what a misfit or a missing value becomes. |

These come along with a type, so name the type once: `Percent = (: number min: 0 max: 100 suffix: "%")`, then `(=> [amount: Percent] ...)`.

## Where things are put

| Key | Meaning |
|---|---|
| `canvas-at: [x y]` | Puts a value that is not drawn on the canvas as a card, there. On what is named, outside any coercion. |
| `canvas-width: 160` | With `canvas-at`: how wide the card is, on screen. It shows as much as fits: the widget alone, then its name, then more (a color's code, a point's numbers). See the `canvas` topic for the widths. |
| `graph-at: [x y]` | Where a binding of a let-block is in the node graph view of that block. |
| `graph-result-at: [x y]` | On what a let-block ends with: where the graph's result node is. |

## How a call is taken hold of

| Key | Meaning |
|---|---|
| `handles` | On a function: the handles a call to it has on the canvas. See the `handles` topic. |
| `box` | On a function: what the selection box does to a call (scale, turn). See the `handles` topic. |
| `changesFirst` | On a parameter's type: working backward changes what refers to this argument before the others. |

## Marks written short

`@x` (locked) and `#_x` (bypassed, hidden as a row) are metadata too, written as marks. They are not keys to write in `^{...}`.
