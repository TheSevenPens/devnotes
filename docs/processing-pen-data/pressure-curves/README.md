---
description: >-
  What a pressure curve is, where it sits between the pen and the brush, the
  kinds of curve and when to use each, and how to check one without a pen. The
  first of several pages on pressure curves.
---

# Pressure curves

A pen reports how hard it is pressed as a number from 0 (not pressing) to 1 (as hard as it can measure). A **pressure curve** changes that number before the brush uses it. It answers one question: _at this much pressure, how much effect should the brush give?_

Artists change it because pens and hands differ:

* Some people press hard and some lightly. A light hand on a straight curve never reaches a thick line.
* Pens that sense pressure electromagnetically (EMR pens, as in most Wacom tablets) can need a lot of force to reach full pressure, more than many people want to use. The recorded stroke used throughout these pages, drawn on a Wacom Intuos Pro, never goes above 76%; the strokes in another [Stroke Corpus](https://github.com/TheSevenPens/StrokeCorpus) recording, on a Wacom Cintiq 24, all stay below 45%.
* At very light pressure a pen wobbles: partly the hardware, partly that no hand holds about one gram of force steady. A small **dead zone**, where light pressure gives nothing, stops faint accidental marks.

**These pages** explain how to build pressure curves for an app: the kinds of curve and their maths, how an artist edits one, and how to check it all without a pen in hand. They come with a [working reference](reference/) whose checks back every claim made here.

| Page                                                  | What it covers                                                                                 |
| ----------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| This page                                             | What a curve is, where it goes, which kind to choose                                           |
| [Simple curves](simple-curves.md)                     | Curves set by a few numbers: endpoints and a bend, a range with free ends, an S-curve          |
| [Point and Bezier curves](point-and-bezier-curves.md) | Curves the artist shapes with control points, or with points and handles like a vector drawing |
| [Editing a curve](editing-a-curve.md)                 | How artists expect the editor to look and behave, based on how real apps do it                 |
| [Checks](checks.md)                                   | Expected values and the reference's checks, so an implementation can be tested                 |

## Two words first

* **Input** is the pressure the pen reports, after anything the operating system and browser have done to it. In a web page it comes in steps of 1/1024 on Windows ([Pressure levels](../../build-a-pen-web-app/6-live-input.md#pressure-levels)).
* **Output** is what the curve gives back, also from 0 to 1. The brush turns it into something visible: usually size, sometimes opacity, sometimes both.

A curve is drawn on a square plot: input along the bottom, from 0 on the left to 1 on the right; output up the side, from 0 at the bottom to 1 at the top. A **straight curve** runs corner to corner at 45°: output equals input, and the curve changes nothing.

## Where the curve sits

```
pen touches
   │
   ▼
raw pressure (0..1) ──► pressure smoothing ──► curve ──► brush dynamics ──► the dab
                          (optional)                    (size, opacity)
```

**Contact and the curve are separate.** Whether the pen is touching is decided before the curve, from the pen's buttons and pressure ([Contact](../../build-a-pen-web-app/6-live-input.md#contact-is-not-pointerdown-and-pointerup)). The curve only decides how much ink a touching pen puts down. An output of 0 means **no ink**, not "the pen lifted": a pen that presses lightly into the dead zone and then harder, without lifting, makes a gap and then carries on, as one stroke.

**Smoothing before the curve, not after.** If pressure is smoothed, do it before the curve. A curve has no memory: it maps each number on its own. Smoothing does have memory, and the order changes the result whenever the curve is not straight. Take a light pen wobbling between 8% and 20% around a dead zone at 15%. Smoothed first, the pressure settles near 14% and stays in the dead zone: no ink. Curved first, every wobble above 15% gets through, and smoothing those leaves a faint line about 3% strong that nobody asked for (check C8). WebPressureExplorer offers both orders so the difference can be seen.

**Curves stack.** Pressure can pass through several curves before the brush:

1. the **tablet driver's** curve (Wacom's "tip feel", for example), applied before the app sees anything;
2. an **app-wide** curve, if the app has one (Krita's global input pressure curve, Procreate's in its preferences);
3. a **per-brush** curve.

Each one changes what the next one receives. An app should say which it offers, and it usually needs only one of its own two. The [Part 2 painter](../../build-a-pen-web-app/painter/3-pressure-and-smoothing.md#editing-the-curve) gives each brush its own curve and has no app-wide one.

## Which kind of curve

| Kind                     | Set by                                                                                                            | Good for                                                                                     | Page                                                                |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| **Endpoints and a bend** | A dead zone, a "full at" point, and one bend                                                                      | Most apps: three controls cover what most artists change                                     | [Simple curves](simple-curves.md#endpoints-and-a-bend)              |
| **Range**                | Two end points that move in both directions, plus a bend; optionally no ink below the range, and softened corners | A minimum output (light strokes never thinner than a set size) or a cap (never full) as well | [Simple curves](simple-curves.md#a-range-with-free-ends)            |
| **S-curve**              | Two end points and a steepness                                                                                    | Light and heavy pressure both gentle, the middle quick                                       | [Simple curves](simple-curves.md#an-s-curve)                        |
| **Points**               | Control points, joined by straight lines or by a smooth curve                                                     | Any shape, with an editor that is easy to build                                              | [Point and Bezier curves](point-and-bezier-curves.md#points)        |
| **Bezier**               | Points with handles                                                                                               | Any smooth shape, edited like a vector drawing                                               | [Point and Bezier curves](point-and-bezier-curves.md#bezier-curves) |

**Start with endpoints and a bend.** It is what the Part 2 painter uses, it is quick to build and to explain, and it covers the common needs: a dead zone, full pressure sooner, and softer or firmer in between. Add points or a Bezier curve when artists ask for shapes it cannot make.

**Keep curves from going down.** A curve whose output falls as pressure rises (pressing harder gives a thinner line) is almost never wanted, and is confusing when it happens by accident. Every kind on these pages can be kept "never decreasing", and the reference does so by default.

## Testing without a pen

A curve can be built and checked entirely from numbers and recorded strokes:

* **Numbers.** Each kind of curve has exact expected outputs for chosen inputs. With a dead zone at 10%, "full at" 80% and no bend: 5% gives 0, 45% gives 50%, 80% gives 100% ([Checks](checks.md)).
* **A recorded stroke, before and after.** Draw the same real stroke twice, once with a straight curve and once with the curve being tested, side by side. The reference uses a stroke from [Stroke Corpus](https://github.com/TheSevenPens/StrokeCorpus), recorded on a Wacom Intuos Pro large (PTK-870) with a Pro Pen 3. Here, "full at" is moved to 76%, the stroke's heaviest pressure, and its heaviest part reaches full width for the first time:

![The same recorded stroke drawn with a straight curve (left) and with "full at" moved to 76% (right). On the right the heavy middle section is wider.](../../.gitbook/assets/before-after-full-at-76.png)

The same comparison shows a dead zone (light ends disappear), a softer bend (the whole stroke thickens), or a mistake (a curve that does nothing, or the wrong way round). An editor can show it live, redrawing the recorded stroke as the artist drags the curve ([Editing a curve](editing-a-curve.md#show-the-effect-on-a-recorded-stroke)).

Stroke: [Stroke Corpus](https://github.com/TheSevenPens/StrokeCorpus), recording `smooth-pressure-change-intuosprolarge-2025-20261008-210456`, first stroke; CC BY 4.0, by TheSevenPens. Positions moved to start near (0, 0); pressure divided by the device's full scale and rounded to the 1/1024 steps a browser on Windows delivers.

## The reference

The [reference](reference/) implements every curve on these pages, an editor for each, the before-and-after previews and a pen test pad. Its 17 checks pass at display scales 1, 1.25, 1.5, 2, 2.25 and 3 in headless Chromium, and each of 18 known mistakes, put back one at a time, makes its check fail. It has not been used with a real pen yet.

It was written after reading how [WebPressureExplorer](https://github.com/TheSevenPens/WebPressureExplorer) handles the same curve types, without copying its code; where the two differ, these pages say so.
