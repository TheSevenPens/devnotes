---
description: >-
  Part 5, page 18. The vector eraser in its three modes - whole line, up to
  intersection, touched part only - what counts as touching and as crossing
  (centre lines, not ink), loops and closed shapes, wh
---

# 18. Vector erasers

> **Read alongside this page:** [17. Vector layers](17-vector-layers.md), for strokes, positions along them and exact cutting.

The vector eraser is the main reason inkers use vector layers. It removes **whole lines, or whole parts of lines**, cleanly: no stray pixels at the edges, no half-erased anti-aliasing, and what is left is still a line that can be edited. Clip Studio Paint's has three modes, and so does this app's:

![One swipe of the eraser (pink) over a hash of four lines, and the result in each mode. Whole line: the top line is gone. Up to intersection: only the part of the top line between the two verticals is gone. Touched part only: a gap as wide as the eraser.](../../.gitbook/assets/vector-erasers.png)

| Mode                   | What one touch removes                                                                 |
| ---------------------- | -------------------------------------------------------------------------------------- |
| **Whole line**         | Every stroke it touches, entirely                                                      |
| **Up to intersection** | The part of a touched stroke between the nearest crossings on either side of the touch |
| **Touched part only**  | Just the stretch of line inside the eraser: a gap as wide as the eraser                |

## Rules for all three modes

* **A stroke is touched where its centre line comes within the eraser's radius,** not where its ink does. Rubbing the soft edge of a thick line does nothing (check VE1); the artist aims at the line itself. This is how Clip Studio Paint behaves.
* **Erasing removes and cuts strokes. It never adds anything.** In Clip Studio Paint, a brush painting with the _transparent_ color on a vector layer does not erase: it adds an invisible stroke, which still counts as a line for _erase up to intersection_ and for filling, and confuses both. In this app, **every** way of erasing on a vector layer (the eraser, a brush in erase mode, the pen's eraser end) is the vector eraser.
* **The pen's eraser end erases whatever tool is chosen.** On the Cintiq, the Mac run's Fill tool still filled with the eraser end. Fixed, the eraser end takes over from any drawing tool (Fill, selection, shape, eyedropper) while it is near the screen, the tool palette shows Eraser highlighted, and the chosen tool comes back when the pen is turned round. A floating transform is finished or cancelled first.
* **What is left is exactly what was there.** Pieces are cut exactly ([page 17](17-vector-layers.md#cutting-a-stroke-exactly)), keep the stroke's brush, color, seed and dabs, and are strokes in their own right, editable and erasable. A piece shorter than half a pixel is dropped.
* **One swipe, from pen-down to pen-up, is one undo step,** however many strokes it changed (check VE1).

## Up to intersection

This mode stops at **crossings**: places where the touched stroke's centre line crosses another stroke's centre line, or its own, and at **ends resting on it**, where another stroke's end lies on its centre line (below). Sorted along the stroke, the crossings divide it into **spans**; the eraser removes every span it touches:

| Case                                                             | What is left                                                                    |
| ---------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| A touch on an end, beyond the last crossing                      | The stroke, trimmed back to that crossing, exactly on its original course (VE9) |
| A touch between two crossings                                    | Two strokes: the parts either side (check VE2)                                  |
| A stroke with no crossings                                       | Nothing: it goes whole, as in _whole line_ mode (VE2)                           |
| A stroke that loops over itself, touched on its tail             | The loop, with the tail gone (VE4)                                              |
| …touched on the loop                                             | The two ends, meeting where the loop crossed (VE4)                              |
| A closed shape crossed in two or more places, touched on one arc | One open stroke: the rest of the shape (VE4)                                    |
| A closed shape crossed in one place, or none                     | Nothing                                                                         |
| A stroke with another's end resting on it                        | As for a crossing: it stops there (VE8)                                         |

### Centre lines cross, not ink

**Only centre lines crossing count.** Two thick lines whose ink overlaps, but whose centre lines do not meet, do not stop the eraser: the touched line goes whole (check VE3).

![Left: a thick vertical line ends with its ink overlapping a thick horizontal one, but its centre line (blue) stops short. Right: after erasing near its lower end, it has gone entirely.](../../.gitbook/assets/centre-lines.png)

This surprises artists in Clip Studio Paint, where it works the same way (Seven checked it there, 13 December 2026: two thick strokes whose ink merged into one shape, but whose centre lines were apart; erasing up to intersection on one removed it entirely, exactly as _whole line_ would have). Explain it in the app's notes. Inkers often end a line _on_ another by eye, and the centre line usually stops a little short or runs a little past; such lines do not stop the eraser either, unless the end is within half a pixel of the other centre line (next section).

### Where a trimmed line ends, and why its end then counts

When the eraser trims a line back to a crossing, **cut it exactly at the crossing, on its original course**: the curve up to that point is unchanged, and the new end lies on the other centre line (to within a millionth of a pixel in the reference: find the crossing roughly on flattened lines, then exactly on the curves by Newton's method; check VE9).

Clip Studio Paint does not. Seven tested it (13 December 2026) on a line that loops over itself: erasing the tail removed it, but the remaining line no longer followed its course into the crossing. Its last part turned and ran straight to a point near, but not at, the crossing. With a thick line the kink hides in the ink; with a 3-pixel inking line it shows as a dark blob where the curve should flow into the other line. It looks as though Clip Studio Paint cuts at its control points and joins the last one to the new end with a straight segment. Artists find it messy, and the app should not copy it.

A line trimmed this way **ends exactly on another line**: a T-junction. The artist sees a junction there, and expects it to stop the eraser later, just as a crossing does. Clip Studio Paint agrees: in Seven's test, erasing the far end of the same line afterwards stopped at that junction and left the loop. So: **an end resting on a centre line**, within half a pixel, **stops the eraser like a crossing**, whether it is another stroke's end or the same stroke's other end (check VE8). Ends further away, drawn near another line by eye, do not count.

![A loop drawn as one line, with its centre line shown in orange as Clip Studio Paint's path display does. Left: erasing its right tail. Middle: the tail is gone, and the line now ends exactly at the old crossing, on its original course; erasing its other end. Right: the line was erased back to that junction, leaving the loop.](../../.gitbook/assets/trimmed-ends.png)

### Lines that run along each other do not cross

A stroke traced exactly over another, or a copy of one, **touches it all along**. Flattened into short straight pieces, the two lines then "cross" wherever rounding happens to put them: the vectors reference found 236 crossings on two identical 200 px lines, and none at all once one of them moved by a millionth of a pixel. Erasing across the pair cut a 5 px gap out of each, at places decided by rounding. (lib2geom, Inkscape's geometry library, has a test for exactly this case; devnotes #106.)

The rule: **an overlap is not a crossing.** Where two centre lines meet, look a twentieth of a pixel along the line each way. If the line on _both_ sides still lies on the other line (within 1/200 of that step), the meeting point is part of an overlap; drop it. Where one line joins another at an angle, runs along it and leaves it, only one side lies on the other line at the joining point and at the leaving point. So those two points still count, and they stop the eraser. Lines that really cross at more than about 0.3° still cross; a crossing shallower than that is, to the eye, a tracing. Swiping across two identical strokes with _up to intersection_ now removes both whole, as for any stroke that crosses nothing (check VE12).

One crossing found twice is still one crossing. Two flattened pieces that meet at it can both report it, and so can both sides of a closed stroke's seam (at s = 0 and at s = n). Merge any within a millionth of a pixel along the stroke, and on a closed stroke compare the last with the first. The vectors reference used to count a crossing at an ellipse's seam twice (check VE13).

### Finding crossings exactly

Find crossings roughly first, between the flattened lines (short straight pieces, half a pixel or less), then make each exact on the curves themselves with Newton's method. With `A(a)` and `B(b)` the two curves, and `A'`, `B'` their derivatives:

```
repeat until the step is tiny:
  f   = A(a) − B(b)                      // the gap, a 2-vector
  da  = A'(a);  db = B'(b)
  det = −da.x × db.y + db.x × da.y       // of the 2×2 matrix [da, −db]
  a  += (f.x × db.y − db.x × f.y) / det    // solves [da, −db] · (Δa, Δb) = −f
  b  += (f.x × da.y − da.x × f.y) / det
```

Check the signs against VE9: Gemini's build had one wrong, and VE9 caught it. When testing a stroke **against itself**:

* skip the pairs of flattened pieces that are neighbours, or every anchor counts as a crossing (where one piece ends the next begins);
* but do test a segment against the rest of **itself**: one cubic segment can loop and cross itself;
* and when looking for the stroke's **own end** resting on it (the loop test), leave out the stretch next to that end, or the end is found resting on itself.

For the nearest point to an end (for ends resting on a line), use Newton's method too: a coarse search stalls at about a thousandth of a pixel, short of the millionth VE9 asks for.

**Speed.** Testing every flattened piece of one stroke against every piece of another is slow on long strokes: thousands of pieces each. Put one stroke's pieces into a grid of cells (8 px is fine) and test each piece of the other only against the pieces in the cells it passes through. Keep each stroke's segment lengths once, rather than measuring the curve again for every distance a search asks for.

### Trimmed ends are cut off flush

A thick line trimmed at a thin one still has its **round end**, centred on the crossing, so it sticks out past the thin line by its own radius, a half-disc of ink where the artist erased (Gemini's build showed a 67-pixel bump on a 150-pixel line meeting a 15-pixel one, devnotes #103). Cutting the centre line exactly is necessary for the geometry, and not enough for the pixels.

![Left: a thick line crossed by a thin one, and an eraser on the thick line's right end. Middle: trimmed up to the intersection, its round end still sticks out past the thin line. Right: the trimmed end cut off flush along the thin line.](../../.gitbook/assets/flush-ends.png)

So an end trimmed at a crossing (or at an end resting on a line) also gets a **clip**: a straight line through the crossing, along the direction of the line it was trimmed at, keeping the side the stroke lies on. When drawing, apply it only to the stroke's **dabs within one radius of that end**, by dab distance, not to the whole stroke: a stroke that loops and crosses itself has another, perhaps thin, leg passing through the same place, and that leg must not be cut (check VE10). The centre line is unchanged. Save the clip with the stroke (a point and a direction for each end), keep it on a piece that keeps that end, and drop it when the end stops being an end (Connect) or is moved by hand. A straight clip line is exact for a straight thin line; for a thin line curving tightly under a very thick one, Gemini's build follows the curve's bend as well.

Clip Studio Paint was not checked for this; the flush end is this app's choice, from Seven's testing.

### Which lines stop it

The eraser has a **scope** for which strokes can stop it, with the three choices Clip Studio Paint's fill bucket has (the bucket of [page 13](../painter-depth/13-fill.md) has two of them so far; _reference layers_, a mark the artist puts on layers to look at but not paint on, comes with this stage, for the eraser and the bucket alike):

* **The current layer** (the default);
* **The current layer and the reference layers** (layers the artist has marked as reference);
* **Every visible vector layer.**

Only vector strokes can stop it; pixel layers never do. Whatever the scope, it only ever erases the current layer (check VE7).

### One swipe works from the strokes as they were at pen-down

An artist often erases several things in one swipe. Work out the result from **the strokes as they were when the pen touched down**, and the whole path the eraser has taken so far. **Never find crossings in strokes the same swipe has already cut.**

Why: in the picture below, a bar crosses a short post. The swipe runs along the bar's left half, round below the post's lower end, along the bar's right half, and up to touch the post above the bar. Done step by step, the bar is gone (both its halves were touched) before the swipe reaches the post, so the post has nothing left to stop at, and **the whole post disappears**. Worked out from the strokes at pen-down, the post loses only its top part, stopping where the bar was, as the artist sees it should.

![Left: a bar crossing a short post, and a swipe (pink) along both halves of the bar, round below the post, and up to the post's top part. Middle: worked out from the strokes at pen-down, the bar and the post's top part are gone; the post's lower part stays. Right: worked out step by step, the post has lost its crossing by the time the swipe reaches it, and disappears completely.](../../.gitbook/assets/erase-snapshot.png)

How to do it while the pen moves:

1. At pen-down, keep the layer's strokes (the **snapshot**) and the strokes in the scope.
2. On each frame, work out the result of **the whole path so far** against the snapshot, and show it. Only strokes the path touches need their crossings found, and each stroke's crossings can be kept once found, since the snapshot does not change.
3. At pen-up, the last result replaces the layer's strokes, as one undo step.

Then the result does not depend on the order in which the swipe met things: the same path drawn backwards gives the same result (check VE6).

## Touched part only

Remove the part of each stroke whose centre line is within the eraser, and keep the rest: a gap exactly as wide as the eraser where it crosses the centre line (check VE5). A closed shape cut once becomes one open stroke, the rest of the shape, even when the cut is across the point where the loop starts (VE5). Find the gap's ends precisely, by bisection along the stroke, not at the nearest point of a flattened line, or the gaps come out a fraction of a pixel too wide or too narrow at random.

**Cut the ends square.** The gap is in the centre line; the ink on either side still has its round ends, each reaching half the line's width into the gap. A line thicker than the eraser closes the gap again with its own ink: a 30 px line rubbed with a 10 px eraser shows no gap at all. So clip each end the gap leaves straight across the line, as a trimmed end is clipped along the line it was trimmed at ([above](18-vector-erasers.md#trimmed-ends-are-cut-off-flush)): the ink gap is then the eraser's width too (check VE17). The Mac run does this. Compare with Clip Studio Paint's _Erase touched area_ on a thick line at the end of the run; if it keeps round ends, offer both.

## Showing what will be erased

Clip Studio Paint shows nothing until the pen touches. An app could do better, since the pen hovers: highlight, under the hovering pen, the stroke or span that a touch would remove, so a small slip never deletes a long line by surprise. **Both are valid choices.** This app starts as Clip Studio Paint does (decided with Seven, 13 December 2026); a highlight is a candidate for a later stage.

## Speed

A comic page can hold thousands of strokes. Keep a **bounding box for each stroke and each segment**, so the eraser only tests strokes it can reach, and finds crossings only for strokes it has touched, against only the strokes whose boxes overlap them. Redraw only the tiles the removed and remaining dabs touch ([page 17](17-vector-layers.md#drawing-a-stroke)).

### Erasing while the pen moves: only what changes

The result of a swipe is defined by the whole path against the snapshot. **Working that out again at every pen sample, and redrawing every stroke it returns, is far too slow**: a pen sends 200 samples a second, and redrawing a big stroke takes milliseconds. Gemini's build did this, and also compared each new result with the last by object identity, which is always "changed" because cutting makes new objects: a swipe over a thick line stalled for one to two seconds (devnotes #103). Erasing only ever removes more, so keep a **session** for the swipe:

* For each stroke the swipe has touched, keep **what is erased so far**: a flag (whole line); which spans between crossings (up to intersection; the crossings are found once, against the snapshot, when the stroke is first touched); or the erased stretches (touched part only).
* For each new sample, test **only the new piece of the path**, from the previous point to this one, against only the strokes whose boxes it reaches.
* A stroke has **changed only when something new is erased from it**. Redraw only those. Rubbing back and forth over a span already erased redraws nothing.
* At pen-up, the session's result is the layer's new strokes, one undo step. Do not draw them all again: the screen already shows them.

The session's result is exactly the whole swipe's (check VE11, in all three modes), and 120 samples rubbing out one thick stroke's tail redraw it once.

**Draw the ink and the paths in the same frame.** The path display is on its own canvas, over the drawing. Drawing the ink to the screen straight away, inside the loop over a pen event's coalesced samples, while the paths wait for the next frame, shows the ink gone and the orange path still there, sometimes for a second when work piles up (Gemini's build did, with the drawing canvas in Chrome's low-latency `desynchronized` mode and the overlay not). Collect the changes, and draw both canvases in the same `requestAnimationFrame` ([Performance](../performance.md#part-2-draw-once-per-frame)).

**What to measure:** a swipe of many samples across one large, thick stroke, not only many small ones: thousands of small strokes hide this problem, because each redraw is cheap. Count redraws (a structural check, like VE11's), and report the median and 95th-percentile frame times after the first frame, since the first swipe also pays one-off costs such as flattening every stroke it meets.

## Checks

From the [vectors reference](../reference-vectors/):

| Check | What it tests                                                                                                                                                                                 | Catches                                                         |
| ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| VE1   | Whole line: one swipe removes every touched stroke in one step; rubbing a thick line's ink does nothing                                                                                       | Touching by ink; one undo step per stroke                       |
| VE2   | Up to intersection: an end trimmed to the last crossing, a middle span removed leaving two strokes, a lone stroke removed whole                                                               | Crossings not found                                             |
| VE3   | Overlapping ink with no crossing centre lines does not stop it                                                                                                                                | (A design rule: no fault proof)                                 |
| VE4   | Loops and closed shapes                                                                                                                                                                       | A stroke crossing itself ignored                                |
| VE5   | Touched part only: the gap is exactly the eraser's width; a closed shape opens into one stroke                                                                                                | Imprecise gap ends                                              |
| VE6   | A swipe is worked out from the strokes at pen-down; its direction does not matter                                                                                                             | Step-by-step erasing that cascades                              |
| VE7   | A reference layer's stroke stops the eraser only when the scope includes reference layers                                                                                                     | Scope ignored                                                   |
| VE8   | An end resting on a line stops the eraser there: Seven's loop test, and a T made by trimming                                                                                                  | Junctions that do not stop it                                   |
| VE9   | A trimmed end lies exactly on the crossing, and on its original course                                                                                                                        | Crossings left approximate                                      |
| VE10  | A thick line trimmed at a thin one ends flush, with no ink past it; the thin leg of a stroke crossing itself is not clipped                                                                   | Round ends left sticking out; clips applied to the whole stroke |
| VE11  | 120 samples rubbing one stroke redraw it once; the session's result equals the whole swipe's, in every mode                                                                                   | Recomputing and redrawing at every sample                       |
| VE12  | Identical and overlapping lines do not stop each other; a line that joins, runs along and leaves another meets it twice; a 1° crossing still counts                                           | Fake crossings wherever rounding puts them                      |
| VE13  | Every crossing is real: the point at each reported position lies on the other line to 1e-6 px, on curves too; counts are right (a crossing at an anchor once per pass, at a closed seam once) | Crossings in the wrong place; double counts                     |
| VE14  | 400 seeded random curves, each built to cross x = 100 exactly once, give one crossing each, on the line; trimming stops there                                                                 | Crossings missed on curves                                      |
| VE15  | Both sides of each threshold: an end 0.49 / 0.51 px from a line; a tip touching, 1e-4 short, 1e-4 across; an eraser's edge exactly on a centre line, and 1e-6 past it                         | `<` where `<=` was meant; thresholds off by a hair              |
| VE16  | Each eraser scene, with the swipe moved by ±1e-9 to ±1e-3 px: the same strokes left; ends at crossings unmoved                                                                                | Results that depend on rounding (a design rule: no fault proof) |
| VE17  | Touched part only on a 30 px line with a 10 px eraser: the ink shows a gap as wide as the eraser, cut square across the line                                                                  | Round ends that close the gap again                             |

## Things that go wrong

* **Erasing with a transparent stroke** that is still a line to every other tool.
* **Touching by ink, not by centre line,** so rubbing near a line erases it.
* **Finding crossings in what the swipe has already cut,** so whole lines vanish.
* **Trimmed ends that bend** towards the crossing instead of following their course, or land near it instead of on it.
* **Trimmed ends left round,** sticking out past a thinner line, or closing a touched-part gap in a thick line.
* **A pen's eraser end that the current tool ignores,** so turning the pen round fills or selects instead of erasing.
* **Recomputing the swipe and redrawing everything at every pen sample.**
* **The ink and the paths drawn in different frames.**
* **Crossing tests that miss a line crossing itself,** so erasing a loop's tail removes the loop.
* **Overlapping lines counted as crossing,** so a line traced over another is cut wherever rounding falls.
* **A crossing counted twice,** at a closed stroke's seam or where two flattened pieces meet.
* **Pieces drawn afresh,** so the grain of what is left shifts ([page 17](17-vector-layers.md#where-the-dabs-go-so-nothing-shimmers)).
