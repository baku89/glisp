# What a canvas program is

A program is one vector. Each element is a row, usually with a name, and the first is in front.

<!-- program -->
```glisp
[
  dot = (style (path.circle [200 150] 40) fill: "#ff4d2e")
  box = (style (path.rect [100 100] [240 160]) stroke: "#222222" width: 3)
  gap = 24
  bg = (solid "#f4f1ea")
]
```

- Anything can be a row, and only what can be drawn is drawn: a path, a styled path, a vector of those, an artboard, a `solid`. `gap` above is a number, so it is only there to be referred to.
- Order is the layer order: the first row is on top, so a background goes last.
- A name is unique among the rows of one vector. Names with spaces are written `layer\ 1`.
- Coordinates are in pixels, x to the right and y down, as in SVG.
- Rows can refer to each other in any order, by name.

## Painting: `style`

A bare path has no look of its own: the canvas shows it faintly, so that it can be found and worked on, and an export has nothing of it. `(style path ...)` says how it looks:

```glisp
(style p fill: "#1473e6")
(style p stroke: "#000000" width: 2 cap: "round" join: "round" dash: [6 4])
(style p fill: "#ff0000" opacity: 0.5 blend: "multiply")
(style p fill: (gradient.linear [{t: 0 v: "#ff0000"} {t: 1 v: "#0000ff"}] [0 0] [1 1]))
```

Colors are strings as CSS has them (`"#rrggbb"`, `"#rrggbbaa"`), or made with `color.rgb`, `color.hsl`, `color.oklch`, `color.mix` and the rest of `color.*`. A gradient's `from` and `to` are in the box of what is filled, `[0 0]` its top left and `[1 1]` its bottom right.

## Shapes

`functions` with a word finds them, and `signature` says how each is called. A few to start from:

| Call | |
|---|---|
| `(path.circle center radius)` | |
| `(path.rect origin size)` | `size` is `[w h]` |
| `(path.roundRect origin size radius)` | |
| `(path.line start end)`, `(path.polyline p1 p2 ...)`, `(path.polygon p1 p2 ...)` | |
| `(path.ngon center radius sides)`, `(path.star center outer inner points)` | |
| `(path.arc center radius start end)` | angles in degrees |
| `(path.belt [[center radius clockwise] ...] closed)` | a rope pulled tight around circles, each gone around clockwise (`true`) or not; it crosses over between two gone around opposite ways |
| `(path.text origin "text" size: 40)` | outlines of text, from its baseline |
| `(path.d "M 0 0 L 10 10 Z")` | SVG path data |
| `(path.unite a b)`, `path.subtract`, `path.intersect`, `path.exclude` | booleans |
| `(path.offset p distance)`, `path.roundCorners`, `path.smooth`, `path.dash` | modifiers |
| `(path.toCubicBezier p)` | every line and arc as a cubic curve |
| `(path.balloon p tension)` | swollen between its corners like a bun: one point in the middle of each side, and no corners; `tension` is 1 unless said |
| `(path.transform p matrix)` | with `(mat2d.translate [x y])`, `(mat2d.rotate degrees)`, `(mat2d.scale [x y])`, `(mat2d.trs ...)` |

A path does not carry a transform. To move a shape, change its arguments (its center, its origin). `path.transform` is for when a shape has to be turned or scaled as a whole.

## Many of something

A row can be a vector of things to draw, so `map` makes many:

<!-- program -->
```glisp
[
  dots = (map (range 0 12) (=> [i: number]: _
    (style (path.circle [(+ 60 (* i 40)) 100] (+ 4 i)) fill: "#1473e6")))
  count = 12
]
```

A vector of named rows is a group, and its rows are rows of their own: `eyes = [left = (path.circle [80 80] 10) right = (path.circle [140 80] 10)]`.

## Sharing a value

Name it once and refer to it. Dragging either shape on the canvas then changes the one value both go by.

<!-- program -->
```glisp
[
  a = (style (path.circle [100 100] r) fill: ink)
  b = (style (path.circle [220 100] r) fill: ink)
  r = 40
  ink = "#222222"
]
```

The `refer` tool writes such a reference for you, between two tool paths. A part with no name is reached with a path in code: `../a/center:` is the `center` argument of the row `a`.

## Types a canvas knows

A slot's type decides its widget and its handle, so use these in the signatures of functions you write: `point` and `vec2` (a pair of numbers), `size`, `Length` (0 or more: a radius, a gap), `SignedLength` (an offset), `StrokeWidth`, `angle` (degrees), `percent`, `color`, `path`, `rect`, `line`, `mat2d`, `seed`, `int`, `nat`, `Paint`, `Sketch` (what a vector of rows to draw is). `type_at` says which a slot expects.

## Artboards

An artboard is a page: an area, the rows on it, and a fill. Its rows are measured from its top left corner, and it is exported by itself.

<!-- program -->
```glisp
[
  cover = (artboard (rect.new [0 0] [400 300]) [
    title = (style (path.circle [200 150] 60) fill: "#ff4d2e")
  ] fill: "#ffffff" clip: true)
]
```

## Cards: values on the canvas

A number, a color or another value that is not drawn can be put on the canvas, to be seen and changed there, with `canvas-at`:

<!-- program -->
```glisp
[
  ring = (style (path.circle [200 150] 80) stroke: ink width: w)
  w = ^{canvas-at: [320 60] canvas-width: 160} ^StrokeWidth 6
  ink = ^{canvas-at: [320 100]} ^color "#222222"
]
```

The metadata goes outside and the coercion (`^StrokeWidth`) inside. The type decides what the card is: a slider, a swatch, a pad for a point.

`canvas-width` is how wide the card is, in pixels on screen, and a card shows as much as it has room for. With none it is only the widget. From about 110 (160 for a number, text or choice) it shows its name as well, and wider still a color shows its code (190) and a point its two numbers (240). A person resizes it by its right edge.

## Hiding and locking

- `row = #_(path.circle ...)` is hidden: still in the program, still referred to by others, not drawn.
- `@` locks a value against dragging: `(path.circle @[0 0] 10)` keeps its center when the circle is dragged, so only the radius can change.

## Functions of your own

A function is a row like any other, and calls to it are shapes with parameters in the inspector:

<!-- program -->
```glisp
[
  a = (style (pill [100 100] 160 40) fill: "#1473e6")
  pill = ^{label: "Pill" doc: "A bar with round ends, from `at`, `w` wide and `h` tall."}
    (=> [at: point w: Length h: Length]: path
      (path.roundRect at [w h] (/ h 2)))
]
```

### Defaults that draw

A call that a person adds from the canvas (quick-add, the node editor, `apply`) is written with each parameter's default. A type's own default is nothing: 0 for a number or a `Length`, `""` for text, `[0 0]` for a point. So `(=> [at: point w: Length h: Length] ...)` is added as `(pill [x y] 0 0)`, which draws nothing, and looks as if adding it failed.

Say a default on the type of every parameter that would otherwise start at nothing:

<!-- program -->
```glisp
[
  a = (style (tag [100 100] 160 40 8) fill: "#1473e6")
  tag = ^{label: "Tag"}
    (=> [at: point
         w: (: Length default: 160)
         h: (: Length default: 40)
         corner: (: Length default: 8)]: path
      (path.roundRect at [w h] corner))
]
```

- `w: (: Length default: 160)` is added written out, as `(tag [x y] 160 40 8)`, for a person to drag and type over.
- Leave `?` off these parameters. An optional parameter is `(| T unit)` inside the body, which does not fit where a number is wanted, as in `[w h]`, and a call that leaves one out in the middle is easy to get wrong.
- Choose defaults that show the shape at a size that can be seen and taken hold of: lengths in the tens or hundreds, counts of 3 or more (`(: nat default: 5)`), text that is a word, colors that are not the background. The first point parameter is where it is put, so `[0 0]` is fine there.
- A default is also what a wrong or missing value falls back to, so it should always be a valid one.
- Check it as a person would get it: `apply` with only the function's name, then `render`.

Without more, a call is taken hold of by the handles of what its body is made of. To say which handles it has, see the `handles` topic. To say how it is labelled and how its parameters look, see `metadata`.

## What dragging does

Dragging a handle on the canvas works backward from where it was dropped to what has to be written (`solve`). It changes literals: a number written out moves, an expression like `(+ r 10)` changes whatever `r` is, and a locked value stays. Keep this in mind when writing code a person will then edit by hand: write the values they will want to drag as plain numbers and points with names, not buried in arithmetic.
