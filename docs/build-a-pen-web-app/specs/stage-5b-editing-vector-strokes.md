---
description: >-
  Draft. The spec for stage 5B of the agent-build exercise - editing vector
  strokes - shape tools, the object tool, the control point tool with line
  width, Connect by gesture and by choosing the ends, S
---

# Stage 5B: editing vector strokes

> **Draft.** Its guide page is written ([Part 5](../vectors/), page 19). Review it, and this spec, before briefing an agent.

**Folder:** `stage-5b/` · **Starts from:** your own `stage-5a-done` tag · **Ends with:** `stage-5b-done` · **Overview:** [Stage 5](stage-5-vector-layers.md)

## What it is for

Fixing lines instead of redrawing them: joining a hair strand drawn in two strokes, thinning a line's end, nudging a curve, swapping the brush on a finished inking, drawing panel borders and speech balloons as shapes, and putting flat colors under the lines with no halo and no leak.

**The workflow it must support:** on 5A's inked figure, draw panel borders with the rectangle tool and a speech balloon with the ellipse tool; with the object tool, move the balloon and change its line to a thinner brush; with the control point tool, move an anchor on the chin, add one on the shoulder and drag it, make one a corner, and thin a line's end; in a tangle of hair strands, Connect two chosen ends (and see the gesture pick the nearest ones); Simplify a wobbly line; on a pixel layer under the lines, fill each area up to the vector path, with a scattered brush's lines among them; save and reopen.

## Read first

1. [19. Editing vector strokes](../vectors/19-editing-vector-strokes.md).
2. [17. Vector layers](../vectors/17-vector-layers.md), again, for cutting and dab distances.
3. [13. Fill](../painter-depth/13-fill.md), again.
4. [Selection and transform tools](../../painting-app-ui/selection-and-transform-tools.md), for how the object tool's handles behave.

## The screen

5A's screen, with these additions in the left dock's Tools and Tool options:

| Element            | What it does                                                                                                                                                                                                                                                                                                                                                                                        |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Shape tool         | Line, Polyline, Rectangle, Ellipse (remembering the last), each with _Shift_ to constrain (45° lines, squares, circles) and _Alt_ to draw from the centre. On a vector layer it makes strokes; on a pixel layer it paints the same shape with the brush                                                                                                                                             |
| Object tool        | Pick strokes by their centre line; drag a rectangle or lasso to pick several. Handles to move, scale and rotate, as 3C's transform; _Scale line width_ option. Tool options show the selected strokes' color, size, opacity and brush, and changing them restyles the strokes. Delete, copy, paste                                                                                                  |
| Control point tool | Shows the anchors and handles of the stroke under the pen. Drag an anchor or handle; tap the line to add an anchor; options: _Edit_, _Delete point_, _Switch corner_, _Line width_ (drag up or down on an anchor), and the two Connect modes below. Moving an end in _Edit_ never joins it to anything                                                                                              |
| Connect            | Two modes of the control point tool, each its own button: **Drag to connect** shows the open ends as dots; start on one, drag, and lift when the end under the pen is ringed (the preview snaps to it), within 14 screen pixels at any zoom; lifting elsewhere joins nothing and says why. **Tap two ends** highlights each end tapped ("1 of 2 ends selected") and enables _Connect selected ends_ |
| Simplify           | A command on the selected strokes, with a tolerance in pixels. Disabled with nothing selected, with the hint "Tap a stroke or drag around it to enable Simplify"                                                                                                                                                                                                                                    |
| Fill bucket        | Gains **Reference: Reference layers** (5A's mark), and **Fill up to vector path** with _Include vector path_, when the reference includes vector layers                                                                                                                                                                                                                                             |

## Rules

* **Shapes are ordinary strokes**: every eraser mode, Connect, the control point tool and fill work on them.
* **Editing never moves what the artist did not touch:** adding an anchor cuts exactly; moving one redraws only its two segments, and lays marks again only there, along their new length at the brush's spacing; restyling keeps each stroke's seed. Every other mark stays bit for bit ([page 17](../vectors/17-vector-layers.md#editing-lays-marks-again-only-where-the-line-changed)).
* **Connect by choosing ends joins exactly those ends**, whichever direction each stroke was drawn in; the joined stroke passes through both unchanged, **keeping every mark of both**; only the new segment gets new marks.
* **Simplify keeps smooth lines smooth:** no new corners, handles lined up at every new anchor, a closed stroke kept closed, the marks relaid from the old ones ([page 19](../vectors/19-editing-vector-strokes.md#simplify)).
* **Fill up to vector path** stops at centre lines, ignores the vector layers' ink, spreads to side neighbours only, includes the path, and leaks through no gap in the ink.
* Every operation is one undo step, and saved and reopened exactly.

## Left out

Pinch, Redraw and line-reshaping brushes; tracing pixels into vectors; boolean operations on shapes; text; vector fills and gradients.

## Known limitations

As well as [stage 5's](stage-5-vector-layers.md#known-limitations): Connect joins with a straight segment and leaves both ends where they are, as Clip Studio Paint does; melding the two ends into one point (Krita's _merge_) is not offered. Reshape the join with the control point tool. Marks laid again after an edit are an estimate (interpolated from the marks either side); the app cannot know what the brush would have done along a line the pen never drew.

## How it is checked

1. **The guide's checks** for page 19 (ED1–ED8) and 5A's (VS, VE) again, now that strokes can be edited; fault proofs. **Every earlier stage's checks again.**
2. **Tests that combine features:**
   * **The workflow** above, start to finish, with checks after each step.
   * **Shapes erase like lines:** a rectangle crossed by a line, erased _up to intersection_ on one side, leaves one open stroke; Connect closes it again.
   * **Edits are local:** moving an anchor changes no pixel outside its two segments' bounds; adding an anchor changes no pixel at all. Check the data too: every anchor and handle outside the edited segments is unchanged, to the last bit. After each edit, the layer matches a repaint of all its strokes from scratch.
   * **Crowded ends:** in a fan of 20 strand ends within 10 px, Connect by choosing ends joins the chosen pair every time.
   * **Stretched lines stay solid:** drag an anchor so its segments grow to three times their length: the largest step between neighbouring marks there is the brush's own spacing, and every mark outside them is unchanged.
   * **Connect by dragging:** with Drag to connect, lifting on a ringed end joins; lifting anywhere else joins nothing and shows the message; moving an end in Edit never joins. At zoom 25% and 800% the ring appears at the same distance on screen.
   * **Simplify on a wavy line:** far fewer anchors and no corner among them; on a rectangle drawn freehand, the four corners kept; on a closed stroke, still closed.
   * **Every pairing:** Connect end to start, end to end, start to start and start to end, choosing the two strokes in either order: all eight give the same line, both outside ends (the ends not joined) stay exactly where they were, and pressure goes straight across the new segment. Save, reopen, and check the handles are where they were.
   * **Fill:** under lines drawn with a scattered brush, fill up to vector path fills each area and leaks nowhere; the ink over the fill leaves no paper-colored halo. A wall drawn as a center line with thick or gapped ink stops the fill on both sides; compare both sides with the path included and not.
3. **Speed:** dragging an anchor on a long stroke redraws at the frame rate; restyling 500 selected strokes takes under a second. (The Mac run, on an M4 Pro: restyling 500 strokes 35 to 55 ms; moving one anchor of a 200-anchor stroke, CPU preview work 1.6 to 3.8 ms median, relaying marks costing more than stretching them did.)
4. **The page starts** every way it is opened; the launcher's links work.
5. **The review comment** for 5B, and the review of stage 5 as a whole.
6. **A real pen, at the end of the run:** the workflow above, with the pen only; control points at a high display scale. Ask Seven specifically whether joining two ends by dragging is obvious without being told, and whether Simplify leaves a smooth line smooth: both failed the Mac run's first Cintiq session and passed after the changes above.
