# Giving a function handles

A function defined in the program is a primitive of that project: a call to it is a shape, with its parameters in the inspector. `handles`, in the metadata on the function's definition, says how a call is taken hold of on the canvas.

`handles` is a function of the same parameters as the function itself, which gives a vector of handles.

<!-- program -->
```glisp
[
  a = (style (disc [200 150] 60) fill: "#1473e6")
  disc = ^{label: "Disc"
           handles: (=> [c: point r: Length] [
             {kind: "translate" at: c}
             {kind: "arrow" at: [(+ c.0 r) c.1] set: (=> [p: vec2] {r: (- p.0 c.0)})}
             {guide: (path.circle c (* r 2))}
           ])}
    (=> [c: point r: Length]: path (path.circle c r))
]
```

Here a call to `disc` has a handle at its center that moves it, an arrow at its right edge that sets the radius, and a circle twice as large that is only shown.

## A handle

A handle is a record. Only `at` is required.

| Key | Meaning |
|---|---|
| `at: [x y]` | Where it is, worked out from the parameters. |
| `kind` | How it looks, which tells what it does. `"point"` if left out. See below. |
| `set: (=> [p: vec2] {name: value ...})` | Taken to `p`, the parameters that change, by name. Those it does not name stay as written. |
| `pivot: [x y]`, `turn: degrees` | For one that turns something: what it turns around, and the angle it turns. |
| `angle: degrees` | Which way it points, for kinds that have a direction (`arrow`, `chevron`, `slide`). |
| `name: "text"` | What this place is called, shown when something snaps to it. |
| `guide: path` | Not a handle: a path that is only shown while the call is selected. A record can be only this. |

Kinds:

| `kind` | Use it for |
|---|---|
| `"translate"` | The handle that takes the whole shape. Dragging the shape itself goes by this one. |
| `"point"` | A place that can be put anywhere: a vertex, a control point. |
| `"arrow"` | A length pulled along a direction: a radius, a width. |
| `"chevron"` | As `arrow`, drawn as the head at the end of a line that is the length. |
| `"direction"` | Something turned toward where the handle is, around `pivot`. |
| `"dia"` | A count, such as a number of sides. |
| `"slide"` | A place that goes along a line, along `angle`. |

Another kind is drawn as `"point"`.

## Three ways a handle changes the call

1. No `set`: `at` is worked backward. `{at: c}` taken to a place writes that place into the argument `c`. When `at` is exactly a parameter, the handle is that argument's place, and others can snap and refer to it. An expression works too (`at: [(+ c.0 r) c.1]`), and then working backward decides which argument changes. Say it with `set` when that is not what you want.
2. `set`: a function of where the handle was taken, giving a record of the parameters to change. This is the dependable way for anything but a plain place. Values are written as given, so round them there if they should be round: `{sides: (round (/ (- p.0 c.0) 10))}`.
3. `pivot` and `turn`: `{kind: "direction" at: tip pivot: c turn: a}`. Dragged around the pivot, the angle becomes as much more as it was taken round, past a whole turn, and `turn` is worked backward to that. With SHIFT it goes by 45 degrees.

A function whose parameters are optional has the same optional parameters in `handles`, with the same defaults, and `set` can name a parameter the call left out: `(peg [0 0])` becomes `(peg [0 0] h: 25)`.

Give the function's parameters defaults that draw (the `canvas` topic, "Defaults that draw"), and repeat the same defaults in `handles`: a call added with nothing given then shows a shape with its handles apart from each other, and not all of them on one point.

Once `handles` is said, a call is taken hold of by these and not by the handles of what the body is made of. So list every one that is wanted, the one that moves the whole included.

## A handle that turns

<!-- program -->
```glisp
[
  a = (style (hand [200 150] 90 -30) stroke: "#222222" width: 4)
  hand = ^{label: "Hand"
           handles: (=> [c: point r: Length a: angle] {
             tip = [(+ c.0 (* r (cos (to-rad a)))) (+ c.1 (* r (sin (to-rad a))))]
             [{kind: "translate" at: c}
              {kind: "direction" at: tip pivot: c turn: a}
              {guide: (path.circle c r)}]})}
    (=> [c: point r: Length a: angle]: path
      (path.line c [(+ c.0 (* r (cos (to-rad a)))) (+ c.1 (* r (sin (to-rad a))))]))
]
```

The body of `handles` can be a let-block, as here, as long as it ends with the vector written out.

## The selection box: `box`

Beside `handles`, `box` says what the box around a selection does to a call, when it is scaled or turned. It is a function of the same parameters that gives a record:

<!-- program -->
```glisp
[
  a = (style (disc [200 150] 60) fill: "#1473e6")
  disc = ^{handles: (=> [c: point r: Length] [
             {kind: "translate" at: c}
             {kind: "arrow" at: [(+ c.0 r) c.1] set: (=> [p: vec2] {r: (- p.0 c.0)})}])
           box: (=> [c: point r: Length] {
             even: true
             scale: (=> [x: number y: number about: point]
               {c: [(+ about.0 (* (- c.0 about.0) x)) (+ about.1 (* (- c.1 about.1) y))]
                r: (* r x)})})}
    (=> [c: point r: Length]: path (path.circle c r))
]
```

- `scale` takes how many times as large it is each way and the place that stays still, and gives the parameters that change, by name, as `set` does.
- `turn: (=> [by: angle about: point] {...})` does the same for turning. Leave it out if the shape cannot turn.
- `angle` is how far round the shape already is, so that the box is drawn turned with it. `x` and `y` are then along the box so turned.
- `even: true` says it only scales by as much each way.

## Adding handles with the tools

To a function that is already in the program, without rewriting its body:

```
set_meta  path: "binding:disc"
          meta: "{handles: (=> [c: point r: Length] [{kind: \"translate\" at: c} {kind: \"arrow\" at: [(+ c.0 r) c.1] set: (=> [p: vec2] {r: (- p.0 c.0)})}])}"
```

`edit_at` on `binding:disc` with `^{handles: ...} (=> ...)` does the same when the function changes as well. To add a new primitive, add it as a row (with `edit_at` on a new or existing binding, or `write_program`), then a row that calls it.

Then check, since handles are not in `render`:

1. `check`: a mistake in `handles` is a diagnostic there.
2. `handles_at` with the path of a row that calls the function, as `binding:a`. It lists each handle's `kind` and `at`, how many guides there are, whether the whole can be moved, and whether the selection box can scale it. An empty list means `handles` came to nothing: its parameters do not match the function's, or it does not give a vector of records with `at`.

Things that go wrong:

- The parameters of `handles` differ from the function's. They have to be the same, in the same order, with the same names: `set` names them.
- `at` is not a pair of finite numbers, so the handle is dropped.
- `set` gives a value of the wrong type for a parameter, as a vector for a `Length`.
- The handles were put on the call (`a = ^{handles: ...} (disc ...)`) and not on the function's definition.
- The built-in functions (`path.circle`, `path.rect` and the others) have handles of their own, which a program cannot change. Wrap one in a function of the program to give it others.
