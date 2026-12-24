---
description: >-
  Stroke smoothing from the artist's side - why strokes are not smooth, what
  smoothing costs (lag), the kinds of smoothing apps use, smoothing already
  inside the tablet, pressure smoothing, per-brush se
---

# Smoothing: what the artist feels

> **A pilot chapter** ([devnotes #128](https://github.com/TheSevenPens/devnotes/issues/128)). It is written to be taught from: an agent should be able to explain smoothing from it, build a test app from it, or judge an app's smoothing from it. Its knowledge comes from Seven's experience with about 130 drawing tablets and pen displays, his [drawing tablet docs](https://docs.sevenpens.com/drawtab/guides/drawing/drawing-smooth-strokes), and the apps' own documentation and code. Each claim says whether it is measured, known, observed or only believed.

[Position smoothing](position-smoothing.md) explains the techniques: the moving averages, Krita's four modes, curve fitting. This page explains what those techniques are _for_, and how they feel to the person holding the pen. Read it first.

## A few words first

* A **sample** is one report from the pen: a position, a pressure and the time. A pen sends between 100 and 300 a second.
* **Smoothing** changes the samples before the brush draws them, so the line comes out smoother than the hand and the hardware made it.
* **Lag** is how far the drawn line trails behind the pen tip.
* **Wobble** and **jitter** are the unwanted wiggles smoothing removes. _Wobble_ is a regular waviness most tablets show on slow diagonal lines; _jitter_ is random noise.

## Why strokes are not smooth to begin with

A stroke drawn with a pen is never perfectly smooth. The causes are in the hardware and in the hand ([Drawing smooth strokes](https://docs.sevenpens.com/drawtab/guides/drawing/drawing-smooth-strokes)):

* **The tablet.** All tablets show some diagonal wobble, and some random noise.
* **The surface.** A very smooth surface (an iPad's glass, for example) lets the pen slip off the intended path.
* **The hand and arm.** Drawing from the wrist rather than the shoulder, or at an awkward angle, makes a less steady line.
* **Speed.** **Slow strokes are the least smooth.** A fast stroke carries the hand through small errors; a slow one shows every one of them.

Smoothing is one remedy among several. Artists also zoom in, rotate the canvas to suit the hand, or use a felt nib. An app cannot change those, but it should know that its smoothing is fighting the slow, careful strokes most of all.

## The cost: lag

**Smoothing works by holding the line back,** so live smoothing adds lag. Every app's ordinary smoothing produces good, clean strokes; what differs is how much lag it costs, and how the artist feels it.

**For ordinary smoothing, lag is a time that becomes a distance.** Ordinary smoothing (Basic, below) holds the line back by a roughly fixed _time_. The gap the artist sees is that time multiplied by the pen's speed. A delay of 50 ms at a slow speed is a gap of a few pixels; at a fast speed, the same 50 ms is a long gap. So:

* **Slow strokes tend to hide lag.** Someone inking slowly and carefully may not notice it. Slow strokes are also where smoothing helps most, so this is where to spend it. It is a tendency, not a promise: a very strong setting is still noticeable at slow speeds.
* **Fast strokes show it,** because the pen travels further in the same time.
* **Very short, fast strokes hide it again.** A flick that lasts 0.2 seconds is over before the gap can be seen.
* **Handwriting shows it worst.** Writing is fast, with sudden changes of direction: the line cuts corners, so a capital A gets a rounded top, and small parts of letters can go missing.
* **Sometimes the lag is wanted.** An artist who turns smoothing up for a long, perfectly smooth curve accepts the lag as the price.

**Not every kind of smoothing lags the same way.** A pulled string (below) trails by its fixed length once it is taut, at any speed. Correction after the stroke has no lag while drawing at all; it changes the line after the pen lifts. Prediction hides part of the lag by drawing ahead.

**Lag is more visible on a pen display than on a pen tablet.** On a pen display (a screen you draw on directly), the pen tip and the drawn line are on the same glass, so the gap is right there to see. On a pen tablet (a pad without a screen), the tip is on the pad and the line is on the monitor, so the same lag is much less noticeable. Seven would like to test this one day: ask people who dislike lag to cover their pen display with a sheet of paper, use it like a pen tablet, and see whether the lag still bothers them.

**Pen displays may also have more lag.** _Believed, not measured._ The pen display's digitizer (the part that senses the pen) sits under the screen, and the screen gives off electromagnetic noise. Wacom has said the digitizer must compensate for that noise. How it does so is not public, but the general belief is that it adds some lag.

## Four ways apps smooth

| Kind                                                                               | What it does                                                                                                                                                                                                | How it feels                                                                                                                              |
| ---------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| **Basic smoothing** (a moving average)                                             | Each new sample is pulled part of the way towards the ones before it                                                                                                                                        | Clean lines in every app that does it; the lag is always felt. The common kind                                                            |
| **Prediction** (Procreate)                                                         | The app guesses a little way ahead along the pen's path and draws there                                                                                                                                     | Seems more responsive than it is: it hides part of the lag                                                                                |
| **Correction after the stroke** (Procreate, Clip Studio Paint's _Post correction_) | The stroke is drawn as it comes, then redrawn smoother once the pen lifts                                                                                                                                   | No lag while drawing, but the artist does not see the final line until after lifting; a sharp corner can be taken for a curve and rounded |
| **The pulled string** (Krita's Stabilizer with its delay, Rebelle, Lazy Nezumi)    | The pen drags a weight on a string; the line is drawn where the weight goes, and nothing is drawn until the string is pulled tight. The app draws the string or a circle, so the artist sees the connection | Very steady lines for slow, deliberate inking. Some artists love it; to others, Seven included, it feels disconnected from the pen        |

Basic smoothing is the one every app needs. The other three are additions for particular kinds of drawing. [Position smoothing](position-smoothing.md) covers how each is built.

**What the apps call them** (checked in December 2026):

| App               | Where                               | Its options                                                                                                                                                                                                                                                                                                                                            |
| ----------------- | ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Krita             | Tool Options, _Brush Smoothing_     | _None_; _Basic_ (draws a curve through the samples without moving them: interpolation, so no noticeable lag); _Weighted_ (a moving average, with _Smooth pressure_ inside it); _Stabilizer_ (the pulled string, with _Delay_, and _Stabilize sensors_ for pressure, speed and tilt); _Pixel_ (pixel-perfect lines for pixel art: not smoothing at all) |
| Clip Studio Paint | The brush's _Correction_ settings   | _Stabilization_ 0 to 100; _Adjust by speed_; _Post correction_                                                                                                                                                                                                                                                                                         |
| Rebelle           | The brush's _Line smoothing_ window | _No position smoothing_, _Moving average_, _Pulled string_; pressure smoothing separately                                                                                                                                                                                                                                                              |
| Moko              | The brush editor                    | _Smooth_; _Rope_ with a rope length (a pulled string). Read from its 1.0.1 code, not checked in the app                                                                                                                                                                                                                                                  |

## Smoothing already inside the tablet

Many tablets and drivers smooth the position before the app ever sees it. Its purpose is not artistic: it suppresses jitter from electromagnetic noise. From Seven's testing and from tablet tester Kuuube's ([Pointer lag](https://docs.sevenpens.com/drawtab/core/pointer-lag)):

* **It is small,** far less than an app's smoothing, and too little to cause the hooks and shoelaces described below.
* **It feels "floaty":** a subtle extra lag, as if the pointer were drifting very slightly behind the pen.
* **It differs little between brands.** Between the best and the worst pen display, the difference is perhaps 10 to 15%. Wacom has the least; Huion a little more, close to Wacom; XP-Pen a little more than Huion. No device has none at all, and none has a great deal: on every pen display, some lag between the tip and the pointer is always visible.
* **Most people cannot tell it is there,** because they have never used a tablet without it. It takes many tablets to have something to compare with.

An app's smoothing adds to this. An app cannot remove it, and should not try to measure the pen against a smoothing-free ideal it will never receive.

## Pressure smoothing is separate

Smoothing is not only for position. **Pressure smoothing** removes jumps in the pressure reading ([Pressure smoothing](https://docs.sevenpens.com/drawtab/guides/customizing/pressure-smoothing)).

**Why it matters.** Almost all EMR pens (the kind Wacom, Huion and XP-Pen make, powered by the tablet) are hypersensitive at the light end. Near the **initial activation force** (the lightest press that registers), a tiny change in hand pressure swings the reading between 0 and 20%. That makes a bumpy stroke. A [pressure curve](pressure-curves/) helps; **a pressure curve plus pressure smoothing helps more** than either alone.

**Two pressure details from Moko** (read from its 1.0.0 code and unchanged in 1.0.1, not tested; [How Moko handles pen input](../misc/moko-pen-input.md#pressure)): it lowers the first dab's pressure when it is well above the next readings, so strokes do not start with a blob; and its pressure easing snaps straight to the pen when pressure falls, so smoothing never slows a lift. The second bears on shoelaces, below.

**Keep it separate from position smoothing.** Pressure smoothing on its own adds no position lag. Rebelle lets the artist smooth pressure and position independently. Krita ties pressure smoothing to a position mode: _Smooth pressure_ inside Weighted, and _Stabilize sensors_ inside the Stabilizer ([Krita's manual](https://docs.krita.org/en/reference_manual/tools/freehand_brush.html)). Either way, to fix a pressure problem the artist must also take position lag they did not want. **Rebelle's model is the better one:** two separate settings.

## Smoothing belongs to the brush

**Both settings, position and pressure, belong to each brush,** not to the whole app. Two reasons:

* **Feel.** Smoothing is part of a brush's character. Settings that change no number an artist would name still change how a brush feels: one brush feels like a slippery crayon, another like chalk. Smoothing contributes to that.
* **Use.** A brush for long, flowing, fast strokes needs little smoothing, and so keeps its lag low. A brush for slow, careful work faces hand jitter and digitizer noise, needs more, and its lag does not show at slow speeds anyway. Re-setting smoothing on every brush switch is irritating.

So each brush keeps its own smoothing, as it keeps its own size and pressure curve ([Each brush keeps its own settings](../build-a-pen-web-app/painter/4-brushes-and-tools.md#each-brush-keeps-its-own-settings)).

**Defaults by the brush's job.** No single amount suits every brush. An amount that removes a slow line's wobble rounds the corners of fast handwriting. So:

* **A sketching or writing brush:** little smoothing, about 10 to 15 on the scale below, so fast corners stay sharp (SF8).
* **An inking brush for slow lines:** more, about 50 to 60, or a pulled string, so slow wobble goes (SF2).
* **Pressure smoothing:** Basic 30 (`tau` about 17 ms) on every brush. It is enough to calm the light end without a lag anyone feels in the pressure. _A starting point chosen for the reference app, not yet tested by artists._

These are starting points on this guide's scale. Apps' scales differ: Seven's reviews found Clip Studio Paint's Stabilization at about 50, or Krita's Weighted at a distance of 130 to 200, removes most tablets' diagonal wobble, but those numbers do not translate to another app's.

## Adjusting smoothing by speed

Since slow strokes need smoothing and fast ones show its lag, it is tempting to make smoothing change with speed automatically.

* **Krita's Weighted mode already does this,** without saying so: its smoothing window shrinks as the pen moves faster ([Position smoothing](position-smoothing.md), section _Weighted smoothing_).
* **Clip Studio Paint offers it as a choice,** _Adjust by speed_, with two modes ([its manual](https://help.clip-studio.com/en-us/manual_en/810_subtools/C.htm)). _Increase stabilization when drawing slowly_ smooths small shakes at slow speeds, and does nothing when Stabilization is 30 or higher. _Reduce stabilization when drawing quickly_ eases off in fast strokes to cut the lag. By how much is not documented. Seven has sometimes found it gives a better result.

**Recommendation for now: give the artist explicit control,** and do not add an automatic change the artist cannot see or understand. If an app adjusts by speed, it should say so, and say how.

## The artifacts smoothing causes

Two flaws show up at the ends of fast strokes. Both start with the hand; smoothing is believed to make them worse.

**Hooks at the start** ([Hooks at start of strokes](https://docs.sevenpens.com/drawtab/troubleshoot/tsg-strokes-hooks-at-start)). In a quick flick, the pen lands while still travelling in the direction it came from, then turns. A stroke heading northeast, flicked down from above, first moves a little south. The first few samples point the wrong way, and the line starts with a hook. _Believed, not proven:_ smoothing exaggerates it. How the hook visibly changes with more smoothing (longer, wider, or deeper) has not been described yet.

**Shoelaces at the end** ([Shoelaces at end of strokes](https://docs.sevenpens.com/drawtab/troubleshoot/tsg-shoelaces-at-end-of-strokes)). A stroke that ends in a fast flick covers a long distance with only a few samples. On some pens, pressure is updated at half the rate of position (100 times a second while position comes 200 times), so as the pen lifts, the pressure falls in visible steps, and the end of the line trails off in a long, thin "shoelace". _Believed, not proven:_ lag is involved too, because people have fixed shoelaces by changing their smoothing. The exact mechanism is not known.

**Technique improves both:** a more careful landing, and ending a line slowly rather than flicking away.

## The end of the stroke: always catch up

With smoothing on, the drawn line is still behind the pen when the pen stops or lifts. **Krita, Clip Studio Paint and Rebelle all bring the line up to the pen, in every mode, and none has a setting to turn that off** (Seven, by hand, December 2026; [devnotes #137](https://github.com/TheSevenPens/devnotes/issues/137)). So:

* **Catch-up is always on, with no setting.** When the pen lifts, the line is drawn straight on to where the pen last was.
* **"Where the pen last was" means the last sample with the pen touching:** pressure above 0. The position reported as the pen leaves, with zero pressure, is not part of the stroke. Using it is the usual cause of a stray tail.
* **A sample the pen never sent cannot be recovered.** If the pen lifts between two reports, the line ends at the last report that arrived.
* **The pressure along the catch-up** is the smoothed pressure at the moment the pen lifted.

Krita's Stabilizer has a _Finish line_ option, but it is not a catch-up switch: it draws the samples still waiting in the stabilizer's queue at pen-up. The line also creeps up to a pen held still, because the Stabilizer keeps sampling on a timer. [Pressure and smoothing](../build-a-pen-web-app/painter/3-pressure-and-smoothing.md#the-catch-up-at-the-end-of-a-stroke) builds the catch-up.

## The controls

What the artist sees, for each brush. The words come from artists, not from the algorithms: no artist knows "filtering" or "EMA", and "filtering" can even be read as the app throwing away pen data.

| Control                | Choices                                | Notes                                                                                                                                                            |
| ---------------------- | -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Smoothing**          | **None**, **Basic**, **Pulled string** | _None_ is a mode of its own, not Basic at 0. The artist must be able to see at a glance that no smoothing is done: judging a tablet's raw behavior depends on it |
| **Amount**             | 0 to 100                               | Under the mode it belongs to, so it reads _Smoothing: Basic · Amount: 30_. Not "Position", "Strength" or "Distance"                                              |
| **Pressure smoothing** | **None**, **Basic**                    | Its own group, with its own _Amount_                                                                                                                             |

* **Technical details go elsewhere:** a tooltip or an "about this mode" panel may show the time constant or the algorithm's name. Never as the label.
* **There is no catch-up setting** ([above](smoothing-what-the-artist-feels.md#the-end-of-the-stroke-always-catch-up)).
* **What a larger amount does** should be said where it is set: "more smoothing, more lag". If the app's settings panel has no room for groups or hints (the shell's has neither), a short label such as _P. smooth_ and the hint in the app's help are acceptable; say so in the app's notes.

**Smoothing or stabilization?** Artists use the two words interchangeably, about half and half, and apps disagree: Clip Studio Paint calls its plain smoothing _Stabilization_; Krita calls a pulled string _Stabilizer_. A useful distinction, used in these pages: **smoothing** is averaging the samples; **stabilization** is broader, smoothing plus techniques like the pulled string and the on-screen aids that show them. In an app, use whichever the person's other apps use, and keep the mode names above.

## How it is built

The scale and the algorithms this guide uses. Another app may choose differently; what matters is that the choice is written down, so two builds can be compared.

**Basic smoothing is based on time, not on samples.** Each new sample moves the smoothed position part of the way towards it:

```
k = 1 - exp(-dt / tau)          dt: milliseconds since the last sample
smoothed = smoothed + (sample - smoothed) * k
tau = 160 ms * (amount / 100) ^ 1.6     amount 0 to 100: tau 0 to 160 ms
```

**The scale is curved** so that most of it is spent where artists choose: amount 15 is 8 ms, 50 is 53 ms, 100 is 160 ms. On a straight scale (1.5 ms per point, say), the useful sketching settings would be squeezed into the first few steps, and a sketching default of 15 would already round a fast capital A by 11 px.

With `tau` in milliseconds, the same amount smooths the same way whether the pen sends 100 or 200 samples a second. A smoother that moves a fixed fraction per _sample_ (as [Pressure and smoothing](../build-a-pen-web-app/painter/3-pressure-and-smoothing.md#smoothing-the-exponential-moving-average) first builds it) smooths half as long on a 200 Hz pen as on a 100 Hz one. Amount 0 makes `k` 1: the sample is used as it is.

**Time comes from when each sample arrived,** in milliseconds. Two traps, both met in the pilot on real recordings:

* **Stroke Corpus's `at` is a packet counter on some tablets, not a time.** Use `arrived`.
* **Samples often arrive in bursts with the same time.** Wintab, for example, delivers about eight at once. With `dt` 0, `k` is 0, the smoother freezes for the whole burst, and a 240 Hz stroke turns into a 30 Hz staircase. Spread a burst's samples evenly over the time since the previous burst. A burst at the very start of a stroke has no earlier burst to spread over: leave it as it is. It holds the line still for a few samples, which no one sees.

**Samples with pressure 0 are not part of the stroke,** in the middle as well as at the end. A pen can touch and report pressure 0; Basic would pull the line towards those positions. Leave them out of the smoother and the brush.

**The pulled string** keeps a weight; the brush draws where the weight goes:

```
L = 0.5 * amount                 screen pixels, 0 to 50
d = distance(pen, weight)
if d > L:  move weight towards pen by (d - L), drawing from the old weight to the new
else:      draw nothing
```

* **Measure the string in screen pixels,** so it feels the same at every zoom. _Screen pixels_ means device pixels, the same pixels the test bench draws one document pixel to. On a high-DPI screen the same amount is therefore a physically shorter string. Convert to document pixels by the zoom when the stroke starts.
* **The weight starts where the pen lands,** and nothing is drawn until the string is taut. A tap still leaves a dot, from the catch-up.
* **Show the string:** a line from the weight to the pen tip, and the circle of slack around the weight. It is drawn over the picture, never into it.
* Each point drawn takes the smoothed pressure of the sample that pulled it.

**Pressure smoothing** is the same Basic smoother on the pressure value, with `tau = 120 ms * (amount / 100) ^ 1.6` (0 to 120 ms), before the pressure curve. Its own _None_ passes pressure through untouched.

**Where lag is measured.** Between two samples the pen moves on while the line waits, so the lag depends on when it is read:

* **Basic:** read just after each sample, the lag is about speed × (`tau` − h/2), where h is the time between samples: at Basic 20 on a 200 Hz pen, 19% under speed × `tau`. Averaged over time, which is the same as reading it halfway between samples, it is speed × `tau`.
* **Pulled string:** a taut string's lag is exactly `L` _at_ each sample; halfway between samples it is `L` + speed × h/2.
* **The live readout** reads at each sample, because that is when the app knows both the pen and the line. **SF3** reads Basic halfway between samples and the string at the samples, so each is compared with its own exact value.

## A smoothing test bench

A small app for comparing smoothing settings, like the one in [the smoothing pilot](../build-a-pen-web-app/specs/smoothing-pilot-brief.md), needs a few rules of its own. Without them, two benches give different pictures for reasons that have nothing to do with smoothing:

* **No zoom.** Lag is measured in pixels, and a fixed view keeps those pixels meaningful. Zoom belongs in a painting app.
* **One document pixel per screen pixel.** The document is the canvas area in device pixels unless the bench says otherwise; never enlarged. An enlarged document turns every edge into visible blocks, which looks like a smoothing fault and is not one.
* **The document's exact size is shown,** first in the status bar, as the shell does (`1000 × 750 px`). A smaller document is allowed only as a stated choice, for looking at single pixels.
* **The paper can be hidden, and recolored** ([Layer management](../painting-app-ui/layer-management.md#the-paper)): a dark or loud paper color shows strokes that vanish on white.
* **The live readouts:** lag is the distance between the pen and where the line is being drawn, in screen pixels, while the pen touches; the pen's speed is measured over the last 40 to 50 ms, so uneven timestamps do not make it jump. **Keep the stroke's average and largest lag on screen after the pen lifts,** or the catch-up resets the readout before the artist can look at it.
* **Replay** shows the recorded path and the smoothed path together.

## Testing smoothing with a real pen

Numbers can show lag, but a person with a pen judges it. Two tests, both from Seven's practice:

1. **The desktop test.** With no app open, move the pen around an empty desktop and watch how far the mouse pointer trails the tip. This shows the lag from the tablet, its driver and the operating system, before any app adds its own. It works best on a pen display, where tip and pointer are on the same glass. Repeat in the app, with its smoothing set to None, then at its usual setting: the difference is what the app adds.
2. **The writing test.** Write your name, or a sentence, quickly. Too much smoothing rounds sharp corners (the top of a capital A) and drops small parts of letters. It is the quickest way to feel smoothing's lag, and the test that sets a sketching brush's default.

And three more, for the artifacts and the inking brush:

3. **Slow diagonal lines** at a few angles: the wobble should be gone at the inking brush's usual setting.
4. **Quick flicks,** one after another: look for hooks at the starts.
5. **Lines ending in a flick:** look for shoelaces at the ends.

Do each with smoothing set to None and then on, so the difference is the app's. Write down the tablet, its driver, the app or browser, the display's scale and refresh rate, the brush and its settings, the test and the verdict, so two people's "feels good" can be compared.

## Checks an app's code can run

A person judges the feel; these checks show the code does what it says. They are the same in every build, so two builds are held to the same bar. Synthetic strokes are sampled at 200 Hz with even timing unless a check says otherwise; amounts are on the scale above.

| Check | What it shows                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | Fails when                                                                               |
| ----- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| SF1   | In mode **None**, a Stroke Corpus recording is drawn exactly through the pen's samples, 0 px off. In Basic and Pulled string at amount 0, the same                                                                                                                                                                                                                                                                                                                                                   | Smoothing that is never fully off                                                        |
| SF2   | A slow diagonal at 80 px/s with a ±3 px, 12 Hz wobble: at Basic 50, after the first 0.5 s, no point is more than 1.0 px from the straight line; and the wobble (root mean square) goes down at every step of 0, 20, 50, 80, 100                                                                                                                                                                                                                                                                      | Smoothing that does nothing, or does the reverse                                         |
| SF3   | A straight line at a steady 100, 400 and 1200 px/s, at Basic 20, 50 and 80: the lag in the middle of the stroke, read halfway between samples, is speed × `tau`, within 5%, as a table. With a Pulled string, the lag read at the samples is `L` at every speed, within 0.5 px ([where lag is measured](smoothing-what-the-artist-feels.md#how-it-is-built))                                                                                                                                         | Lag measured in time only; a string whose lag grows with speed                           |
| SF4   | A 360 × 200 px figure eight drawn in 1 s, sampled at 100 Hz and at 200 Hz: at Basic 50 the two smoothed paths stay within 1.0 px. The same stroke delivered in bursts of eight samples with one time each (after a lone first sample) stays within 1.0 px of the evenly timed one. Compare **paths**, not points at the same moments: the furthest any point of one path is from the other path. Point by point, 100 Hz and 200 Hz differ along the path by about speed × Δh/2, which is not a fault | A smoother whose strength changes with the pen's report rate; a staircase from bursts    |
| SF5   | Pressure smoothing Basic 80, position smoothing None: every drawn position equals the pen's, 0 px off, and the pressure's total variation falls by at least 30%                                                                                                                                                                                                                                                                                                                                      | Pressure smoothing that drags position smoothing in with it                              |
| SF6   | Two brushes, each with its own mode and amount for position and for pressure: switching between them brings each brush's four values back                                                                                                                                                                                                                                                                                                                                                            | Smoothing as one app-wide setting                                                        |
| SF7   | A stroke at 1000 px/s, Basic 80, whose last sample has pressure 0 at a different place: the line ends exactly (within 0.01 px) at the last sample with pressure above 0                                                                                                                                                                                                                                                                                                                              | No catch-up (the line ends short); catch-up to the zero-pressure position (a stray tail) |
| SF8   | A capital A's peak, 40 px wide and 60 px tall, drawn in 160 ms, at the sketching brush's default: the line passes within 6 px of the peak                                                                                                                                                                                                                                                                                                                                                            | A default that rounds every corner                                                       |

For each check, put back the fault it guards against and show the check fails, as every page in these notes does. A passing check proves the arithmetic; a replay proves the app is wired to it; a person with a pen judges the feel. Report each separately.

## What is measured, known, observed and believed

| Statement                                                                                                             | Status                                                                                                                   |
| --------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Ordinary smoothing's lag grows with speed; a taut string's does not                                                   | **Known:** it follows from how each works (checked by SF3)                                                               |
| Lag is easier to see on a pen display than on a pen tablet                                                            | **Observed** by Seven; the paper-sheet experiment would measure it                                                       |
| Pen displays have more lag than pen tablets                                                                           | **Believed:** Wacom confirms noise compensation, not its cost                                                            |
| Tablet and driver smoothing differ by about 10 to 15% between brands; Wacom least                                     | **Observed** by Seven across many devices; not measured with instruments                                                 |
| Near the initial activation force, a small change in hand pressure swings the reading by up to 20%                    | **Observed** by Seven on EMR pens                                                                                        |
| Some pens update pressure at half the rate of position                                                                | **Observed** by Seven                                                                                                    |
| Pressure and position smoothing should be separate settings                                                           | **Recommended,** from the light-end sensitivity above                                                                    |
| Krita ties pressure smoothing to a position mode (Weighted's _Smooth pressure_, the Stabilizer's _Stabilize sensors_) | **Documented** in Krita's manual                                                                                         |
| Basic 30 is a good default for pressure smoothing                                                                     | **Chosen** for the reference app; not yet judged by artists                                                              |
| Smoothing makes hooks and shoelaces worse                                                                             | **Believed,** from experience; the mechanism is not known                                                                |
| Krita, Clip Studio Paint and Rebelle always catch up, with no setting to stop it                                      | **Observed** by Seven, by hand, December 2026                                                                            |
| What Clip Studio Paint's _Adjust by speed_ does                                                                       | **Documented** in its manual; by how much is open ([devnotes #137](https://github.com/TheSevenPens/devnotes/issues/137)) |

**No statement in this chapter is yet measured with instruments.** The first would be the paper-sheet experiment, or a recording of a pen held still on several displays.

## See also

* [Position smoothing](position-smoothing.md): the techniques, and Krita's four modes in detail.
* [Pressure curves](pressure-curves/): the other half of taming light pressure.
* [3. Pressure and smoothing](../build-a-pen-web-app/painter/3-pressure-and-smoothing.md): building it into the painter, with the catch-up and taper.
* [10. Stabilisers and symmetry](../build-a-pen-web-app/painter-depth/10-stabilisers-and-symmetry.md): the stabilizer the painter builds.
* From the drawing tablet docs: [Drawing smooth strokes](https://docs.sevenpens.com/drawtab/guides/drawing/drawing-smooth-strokes), [Configure smoothing in applications](https://docs.sevenpens.com/drawtab/guides/drawing/configure-smoothing-in-apps), [Pressure smoothing](https://docs.sevenpens.com/drawtab/guides/customizing/pressure-smoothing), [Pointer lag](https://docs.sevenpens.com/drawtab/core/pointer-lag).
