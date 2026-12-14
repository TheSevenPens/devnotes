---
description: Part 5, page 18. The vector eraser in its three modes - whole line, up to intersection, touched part only - what counts as touching and as crossing (centre lines, not ink), loops and closed shapes, which layers can stop it, why a swipe is worked out from the strokes as they were at pen-down, and the trap of erasing with a transparent colour.
---

# 18. Vector erasers

> **Read alongside this page:** [17. Vector layers](17-vector-layers.md), for strokes, positions along them and exact cutting.

The vector eraser is the main reason inkers use vector layers. It removes **whole lines, or whole parts of lines**, cleanly: no stray pixels at the edges, no half-erased anti-aliasing, and what is left is still a line that can be edited. Clip Studio Paint's has three modes, and so does this app's:

![One swipe of the eraser (pink) over a hash of four lines, and the result in each mode. Whole line: the top line is gone. Up to intersection: only the part of the top line between the two verticals is gone. Touched part only: a gap as wide as the eraser.](images/vector-erasers.png)

| Mode | What one touch removes |
| --- | --- |
| **Whole line** | Every stroke it touches, entirely |
| **Up to intersection** | The part of a touched stroke between the nearest crossings on either side of the touch |
| **Touched part only** | Just the stretch of line inside the eraser: a gap as wide as the eraser |

## Rules for all three modes

* **A stroke is touched where its centre line comes within the eraser's radius,** not where its ink does. Rubbing the soft edge of a thick line does nothing (check VE1); the artist aims at the line itself. This is how Clip Studio Paint behaves.
* **Erasing removes and cuts strokes. It never adds anything.** In Clip Studio Paint, a brush painting with the *transparent* colour on a vector layer does not erase: it adds an invisible stroke, which still counts as a line for *erase up to intersection* and for filling, and confuses both. In this app, **every** way of erasing on a vector layer (the eraser, a brush in erase mode, the pen's eraser end) is the vector eraser.
* **What is left is exactly what was there.** Pieces are cut exactly ([page 17](17-vector-layers.md#cutting-a-stroke-exactly)), keep the stroke's brush, colour, seed and dabs, and are strokes in their own right, editable and erasable. A piece shorter than half a pixel is dropped.
* **One swipe, from pen-down to pen-up, is one undo step,** however many strokes it changed (check VE1).

## Up to intersection

This mode stops at **crossings**: places where the touched stroke's centre line crosses another stroke's centre line, or its own. Sorted along the stroke, the crossings divide it into **spans**; the eraser removes every span it touches:

| Case | What is left |
| --- | --- |
| A touch on an end, beyond the last crossing | The stroke, trimmed back to that crossing |
| A touch between two crossings | Two strokes: the parts either side (check VE2) |
| A stroke with no crossings | Nothing: it goes whole, as in *whole line* mode (VE2) |
| A stroke that loops over itself, touched on its tail | The loop, with the tail gone (VE4) |
| …touched on the loop | The two ends, meeting where the loop crossed (VE4) |
| A closed shape crossed in two or more places, touched on one arc | One open stroke: the rest of the shape (VE4) |
| A closed shape crossed in one place, or none | Nothing |

### Centre lines cross, not ink

**Only centre lines crossing count.** Two thick lines whose ink overlaps, but whose centre lines do not meet, do not stop the eraser: the touched line goes whole (check VE3).

![Left: a thick vertical line ends with its ink overlapping a thick horizontal one, but its centre line (blue) stops short. Right: after erasing near its lower end, it has gone entirely.](images/centre-lines.png)

This surprises artists in Clip Studio Paint, where it works the same way (Seven checked it there, 13 December 2026: two thick strokes whose ink merged into one shape, but whose centre lines were apart; erasing up to intersection on one removed it entirely, exactly as *whole line* would have). Explain it in the app's notes. Inkers often end a line *on* another (a T-junction) by eye, and the centre line usually stops a little short or runs a little past. A future option could count a line that ends within a pixel or so of another as stopping there; for now this app does what Clip Studio Paint does.

### Which lines stop it

The eraser has a **scope** for which strokes can stop it, with the three choices Clip Studio Paint's fill bucket has (the bucket of [page 13](../painter-depth/13-fill.md) has two of them so far; *reference layers*, a mark the artist puts on layers to look at but not paint on, comes with this stage, for the eraser and the bucket alike):

* **The current layer** (the default);
* **The current layer and the reference layers** (layers the artist has marked as reference);
* **Every visible vector layer.**

Only vector strokes can stop it; pixel layers never do. Whatever the scope, it only ever erases the current layer (check VE7).

### One swipe works from the strokes as they were at pen-down

An artist often erases several things in one swipe. Work out the result from **the strokes as they were when the pen touched down**, and the whole path the eraser has taken so far. **Never find crossings in strokes the same swipe has already cut.**

Why: in the picture below, the swipe crosses the bar's right arm, then goes up the post's top arm. Done step by step, the first step cuts the bar back to the middle. Its end now only touches the post, and no longer crosses it, so when the swipe reaches the post's top arm, the post has no crossing left, and **the whole post disappears**. Worked out from the strokes at pen-down, the post's top arm stops at the bar, as the artist sees it should.

![Left: a plus sign, and a swipe (pink) across the bar's right arm and up the post. Middle: worked out from the strokes at pen-down, the right arm and the top arm are gone, leaving an L. Right: worked out step by step, the post loses its crossing and disappears completely.](images/erase-snapshot.png)

How to do it while the pen moves:

1. At pen-down, keep the layer's strokes (the **snapshot**) and the strokes in the scope.
2. On each frame, work out the result of **the whole path so far** against the snapshot, and show it. Only strokes the path touches need their crossings found, and each stroke's crossings can be kept once found, since the snapshot does not change.
3. At pen-up, the last result replaces the layer's strokes, as one undo step.

Then the result does not depend on the order in which the swipe met things: the same path drawn backwards gives the same result (check VE6).

## Touched part only

Remove the part of each stroke whose centre line is within the eraser, and keep the rest: a gap exactly as wide as the eraser where it crosses the centre line (check VE5). A closed shape cut once becomes one open stroke, the rest of the shape, even when the cut is across the point where the loop starts (VE5). Find the gap's ends precisely, by bisection along the stroke, not at the nearest point of a flattened line, or the gaps come out a fraction of a pixel too wide or too narrow at random.

## Showing what will be erased

Clip Studio Paint shows nothing until the pen touches. An app could do better, since the pen hovers: highlight, under the hovering pen, the stroke or span that a touch would remove, so a small slip never deletes a long line by surprise. **Both are valid choices.** This app starts as Clip Studio Paint does (decided with Seven, 13 December 2026); a highlight is a candidate for a later stage.

## Speed

A comic page can hold thousands of strokes. Keep a **bounding box for each stroke and each segment**, so the eraser only tests strokes it can reach, and finds crossings only for strokes it has touched, against only the strokes whose boxes overlap them. Redraw only the tiles the removed and remaining dabs touch ([page 17](17-vector-layers.md#drawing-a-stroke)). Measure a swipe across a page of a thousand strokes; each frame should stay well inside the budget of [Performance](../performance.md).

## Checks

From the [vectors reference](../reference-vectors/README.md):

| Check | What it tests | Catches |
| --- | --- | --- |
| VE1 | Whole line: one swipe removes every touched stroke in one step; rubbing a thick line's ink does nothing | Touching by ink; one undo step per stroke |
| VE2 | Up to intersection: an end trimmed to the last crossing, a middle span removed leaving two strokes, a lone stroke removed whole | Crossings not found |
| VE3 | Overlapping ink with no crossing centre lines does not stop it | (A design rule: no fault proof) |
| VE4 | Loops and closed shapes | A stroke crossing itself ignored |
| VE5 | Touched part only: the gap is exactly the eraser's width; a closed shape opens into one stroke | Imprecise gap ends |
| VE6 | A swipe is worked out from the strokes at pen-down; its direction does not matter | Step-by-step erasing that cascades |
| VE7 | A reference layer's stroke stops the eraser only when the scope includes reference layers | Scope ignored |

## Things that go wrong

* **Erasing with a transparent stroke** that is still a line to every other tool.
* **Touching by ink, not by centre line,** so rubbing near a line erases it.
* **Finding crossings in what the swipe has already cut,** so whole lines vanish.
* **Crossing tests that miss a line crossing itself,** so erasing a loop's tail removes the loop.
* **Pieces drawn afresh,** so the grain of what is left shifts ([page 17](17-vector-layers.md#where-the-dabs-go-so-nothing-shimmers)).
