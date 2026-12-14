---
description: Part 5, page 19. Editing vector strokes - shapes as ordinary strokes, selecting and restyling strokes, moving, adding and deleting control points, changing line width, Connect by gesture and by choosing the two ends, Simplify, rasterizing, and filling up to the vector path.
---

# 19. Editing vector strokes

> **Read alongside this page:** [17. Vector layers](17-vector-layers.md), and [13. Fill](../painter-depth/13-fill.md) for filling.

Being able to change a line after drawing it is the other half of why artists use vector layers. Every tool on this page works on the strokes of page 17, and changes them only by the exact means page 17 describes, so nothing shifts that the artist did not touch.

## Shapes are strokes

The line, polyline, rectangle and ellipse tools make **ordinary strokes**, open or closed, drawn by the current brush. So the erasers, Connect, the control-point tools and filling all work on shapes and freehand lines alike, with nothing special-cased:

* A **line** or **polyline**: straight segments, handles a third of the way along each, corners at every anchor. (With the handles at a third and two thirds, a cubic is a straight line that moves along evenly with `t`, which keeps cutting it simple.)
* A **rectangle**: a closed polyline of four corners.
* An **ellipse**: four cubic quarter-arcs, closed, with no corners. The handles are 0.5523 of the radius (more precisely, 4(√2 − 1)/3); the curve is then within 0.03% of a true ellipse (check ED1).

Pressure for a shape is the brush's at full pressure, unless the tool offers a taper.

## Selecting strokes

**The object tool** picks a stroke by its centre line: the nearest within a few screen pixels of the pen, and a drag selects every stroke its rectangle or lasso touches. With strokes selected:

* **Move, scale, rotate** apply the transform to every anchor and handle: exact, and redrawn sharp at the new size. Scale the brush size with them, or not, as a setting (Clip Studio Paint's *Scale ratio of line width*). The dab distances of page 17 scale with the stroke.
* **Restyle**: change colour, opacity, size or brush for the selected strokes. Each is drawn again with the new settings and its own seed; a texture keeps its grain.
* **Delete**, **copy** and **paste**, as strokes.

## Control points

The **control point tool** shows the anchors and handles of the stroke under the pen, and:

* **Move an anchor or a handle.** Only its two segments are drawn again, thanks to the dab distances (check VS4).
* **Add an anchor** on the line: cut the segment there exactly ([page 17](17-vector-layers.md#cutting-a-stroke-exactly)); the line does not move.
* **Delete an anchor:** refit its two segments as one, through the line they made, within the fitting tolerance.
* **Switch corner:** a smooth anchor becomes a corner (its handles move independently), or back.
* **Line width at a point:** change the pressure at an anchor (Clip Studio Paint's *Adjust line width*), to thin an end or thicken a curve. Keep it separate from the pen's own pressure if the brush uses pressure for more than size.

## Connect

Inkers break lines by accident, or draw one line in two strokes, and need to join them. **Connect** joins the ends of two strokes with a short straight segment into one stroke, which takes the first stroke's brush, colour and seed. Two ends of the same stroke close it into a shape (check ED1). Offer it two ways:

* **By gesture,** as Clip Studio Paint does: drag from near one end to near another. The app joins the ends nearest the start and the end of the drag, each within a few pixels.
* **By choosing the two ends:** with the control point tool, select the two end anchors, then *Connect*.

**The second is essential, not a nicety.** Where many lines end close together (hair, grass, a hatched shadow), the end nearest the gesture is often not the one the artist meant, and the gesture joins the wrong pair (check ED2 builds exactly that case). Choosing the ends removes the guessing. Neither way may move the strokes being joined: the joined stroke passes through both exactly, whichever direction each was drawn in (ED2).

### Two ways to join: a segment, or melding the ends

Apps join two ends in one of two ways, and the guide's app uses the first:

* **Add a segment.** Both ends stay exactly where they are, and a short straight segment joins them. Clip Studio Paint does this (Seven checked, 14 December 2026), and so does Krita's *join*. Nothing the artist drew moves.
* **Meld the ends.** The two end points become one point, halfway between them, with both handles kept. Krita calls this *merge*. There is no extra segment, but both lines move a little at their ends.

Say which one the app does. An app could offer both. Whichever it does, pressure goes straight from one end's pressure to the other's across the new segment, and the rest of both strokes keeps its pressure where it was on the paper (check ED5).

Test every pairing of ends: end to start, end to end, start to start and start to end, each with the two strokes chosen either way round. All eight must join the same line. Also test a stroke's end joined to its own start, which closes it (ED2). Krita tests all of these; the reference's first version tested two.

## Simplify

A freehand stroke fitted tightly can still have more anchors than an artist wants to edit. **Simplify** refits the stroke's own centre line with a larger tolerance (the artist chooses, from about 1 to 5 pixels): far fewer anchors, the line within that tolerance of where it was (check ED3).

## Rasterize, and tracing

**Rasterize** (built in 5A, since selections need it) turns a vector layer into a pixel layer with exactly the picture it had: its pixels are already drawn at the document's resolution ([page 17](17-vector-layers.md#two-kinds-of-vector-layer)), so it is a copy, and one undo step. Artists use it before painting effects over lines that need no more editing.

The other way, **tracing** pixels into vector strokes (Clip Studio Paint's *Convert layer* to vector), also exists in some apps, but is little used for painting work, and is not planned here.

## Fill up to the vector path

Flat colours go on a pixel layer under the lines. With the lines on a vector layer, the fill bucket can stop at **the lines' centre lines** instead of their ink. Clip Studio Paint calls this *Fill up to vector path*:

![Left: a raster fill stopping at the ink of an ellipse drawn with a scattered brush leaks out through the gaps and covers the whole picture. Right: filling up to the vector path fills the inside, up to the centre line, and nowhere else.](images/fill-to-vector-path.png)

* **No leaks through gaps in the ink.** A textured or scattered brush leaves gaps a pixel fill pours through; the centre line has none (check ED4). Lines meant to close must still meet, as centre lines (or within the bucket's *close gap*, [page 13](../painter-depth/13-fill.md)).
* **No halo.** The fill goes right up to the centre line, under the solid middle of the ink; the soft edge of the ink lies over colour, not over paper.

How:

1. **Draw the centre lines as walls**: one pixel wide, each pixel touching the next at least diagonally (step along each segment a quarter of a pixel at a time and mark the pixel under each step).
2. **Ignore the vector layers' ink.** The reference's vector layers take part only through their centre lines. If the fill also looks at their drawn ink, as a fill that samples "all visible layers" would, dabs of a scattered or thick brush that fall inside the shape stop the fill short of the centre line, leaving holes (Gemini's build found this, devnotes #103). Pixel layers in the reference still count as before.
3. **Flood from the tapped point to the four side neighbours only.** A wall whose pixels touch only at corners is still a wall to a fill that never moves diagonally; a fill that also spreads to diagonal neighbours slips through every diagonal step of a curved wall (ED4's fault proof).
4. **Include the path:** add the wall pixels beside the filled area, so the fill reaches the centre line.
5. Then the fill continues as page 13's: expand if asked, stay in the selection, fill the current pixel layer.

The vector layers the bucket looks at are its **reference**, as for the eraser's scope ([page 18](18-vector-erasers.md#which-lines-stop-it)).

## Checks

From the [vectors reference](../reference-vectors/README.md):

| Check | What it tests | Catches |
| --- | --- | --- |
| ED1 | An ellipse within 0.03% of its radius; a rectangle's corners; connecting a line's ends closes it | Wrong handle lengths |
| ED2 | In a crowd of ends, the gesture can join the wrong pair; choosing the ends joins exactly those; all four pairings, in either order, join the same line; a stroke's own ends close it; the input never changes | Connect that ignores which ends were chosen; a self-join left open |
| ED3 | Simplify: half the anchors or fewer, the line within the tolerance measured both ways (original to simplified, and back), the original untouched | Simplify that changes nothing, or covers only part of the line |
| ED4 | Under scattered ink full of gaps, the fill covers the inside up to the centre line and nothing more | Fills that spread diagonally through the wall |
| ED5 | Pressure stays where it was on the paper: after reverse, cut and Connect at 20 places to 0.001, after Simplify to 0.05; across a Connect it goes straight from end to end | Edits that lose or flatten pressure |

## Things that go wrong

* **Shapes as a separate kind of object** that the erasers and Connect do not understand.
* **Connect only by gesture,** so in dense linework the artist cannot join the lines they mean.
* **Adding an anchor by refitting,** which moves the line slightly.
* **Measuring dab distances again** after an edit, so the whole stroke's grain shifts.
* **A fill that stops at the ink** of textured lines, and leaks.
