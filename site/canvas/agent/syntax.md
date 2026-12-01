# Glisp syntax in a page

S-expressions, with no keywords. Whitespace is the only separator: no commas. A closing bracket cannot touch the next token: write `[[1] [2]]`, not `[[1][2]]`. A comment is `;` to the end of the line.

## Values

```glisp
42  3.14  -7  1e-5        ;; number, the only numeric type
"text"                     ;; string, with \n \t \" \\ \uXXXX
true  false
()                         ;; unit: nothing, a missing value
[1 2 3]                    ;; vector
{x: 10 y: 20}              ;; record: keys are bare names followed by ":"
```

There are no keyword literals (`:foo`) and no `nil`, `let`, `def`, `fn`, `if`, `defn` or `quote`.

## Calls

```glisp
(+ 1 2 3)
(path.circle [10 20] 30)             ;; positional arguments
(style p fill: "#f00" width: 2)      ;; keyword arguments, after the positional ones
([10 20 30] 1)                       ;; a vector called with an index: 20
v.0  rec.x  a.b.c                    ;; the same, with "." and a literal index or key
```

`path.circle` is a member of the type `path`: `.` reaches what goes with a type as well.

## Names: `=`

`name = expr` names an expression wherever it stands, for everything around it. There is one kind of name.

```glisp
[a = 10 b = (+ a 1)]                 ;; a vector whose elements have names: [10 11]
{a = 10 b = 20 (+ a b)}              ;; a let-block: comes to its last entry, 30
(+ x = 2 (* x 3))                    ;; an argument can have a name too
```

- `{...}` with `key: value` entries is a record. With `name = expr` entries it is a let-block, where only the last entry may go without a name. Mixing the two is a syntax error.
- Order does not matter for lookup: a name can be used before the line that binds it.
- Metadata, `@` and `#_` go after the `=`: `a = ^{label: "A"} @10`.

## Functions

```glisp
(=> [x: number y: number]: number (* x y))   ;; parameter types are required
(=> [x: number] (* x x))                     ;; the return type may be left out
(=> [c: point r?: Length] ...)               ;; "?" makes a parameter optional
(=> [...xs: number]: number (+ ...xs))       ;; variadic, and spread
(=> {T} [xs: [...T]]: T (xs 0))              ;; generics in braces first
#(* 2 %)                                     ;; short for a function of one argument, %
```

The body is a single expression. For local names, make the body a let-block:

```glisp
(=> [c: point r: Length]: path {
  top = [c.0 (- c.1 r)]
  (path.line c top)})
```

## Choosing and piping

```glisp
(? value number "n" string "s" _ "other")    ;; match by type or value, in order; _ catches the rest
(? (> a b) true a _ b)                       ;; there is no "if": match a boolean
(|> 5 #(* 2 %) #(+ 1 %))                     ;; pipe through functions: 11. % only stands inside #(...)
```

Higher-order functions take the collection first: `(map xs f)`, `(filter xs f)`, `(reduce xs init f)`, `(range start end)`.

## Types

Types are values, and a type is a set of values.

```glisp
number string boolean unit _ !               ;; _ is any value, ! is none
[...number]                                  ;; vector of numbers
[number number]                              ;; a pair
{x: number y?: string}                       ;; record type
(| "round" "butt" "square")                  ;; one of these values
(: number min: 0 max: 100 default: 50)       ;; a type with metadata for its values
^number v                                    ;; coerce v through a type; a misfit becomes the default
```

Nothing throws. A failure comes to `()` with a diagnostic, and a typed slot turns `()` into its type's default. So wrong code still gives a value: read the diagnostics (`check`).

## Paths in code

A path refers to a place in the program by its structure instead of by a bare name.

```glisp
[c = (path.circle [0 0] 10)
 d = (path.circle ../c/center: 20)]          ;; d's center is c's center argument
```

- A path starts with `./` (the node this is written in), `../` (its parent) or `/` (the root of the program).
- Segments: a name (`c`), a key followed by `:` (`center:`, a call's argument by its parameter's name, or a record's field), or an index (`0`).
- `/c/center:` from the root means the same wherever it is written.
- A bare name is simpler when the thing has one. Use a path for a part that has no name.

## Marks

```glisp
@10                  ;; locked: dragging on the canvas and working backward leave it alone
#_(path.circle ...)  ;; bypassed: stays in the program, comes to () where it stands
^{label: "W"} 100    ;; metadata, a record after ^, before the expression
```

One `^{...}` per expression: combine keys in one record. See the `metadata` topic.

## Numbers that matter here

- Angles given to shapes and matrices are in degrees (`path.arc`, `mat2d.rotate`, `color.oklch`). `sin`, `cos` and `tan` take radians: convert with `(to-rad a)`. `pi` and `tau` are bound.
- There is no clock and no `Math.random`. `(random.number seed)` is a function from an index to a number from 0 to 1: `((random.number 42) 0)`. `(random.between seed lo hi)` and `(random.pick seed xs)` are the same kind.
