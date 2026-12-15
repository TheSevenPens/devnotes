// Replay: plays a recorded pen stroke into the window as the pen input a live pen would give,
// so the app behind the shell receives it through its own input code and needs no change to be
// benchmarked. The rules are the benchmark spec's (painting-app-ui/shell-spec/benchmark.md).
//
// How it enters: as Avalonia pen pointer events (a Pointer of type Pen, with pressure, tilt and
// twist), raised on the element under the point and routed as Avalonia routes them, tunneling
// from the window down and bubbling back up, so the shell's canvas host decides which contacts it
// owns and the app's own handlers receive them. During contact, every event goes to the element
// the pointer is captured to, or else the one that received the down. This is what the web
// shell's replay does with script-made PointerEvents. Avalonia's raw input entry point, which a
// platform's pen driver uses, is private API, so the replay does not use it.
//
// What this skips is everything below these events: Windows, the pen driver, Wintab, WinPenKit
// and Avalonia's own input manager. That path is tested once, in final qualification, with
// injected pointer input (build-a-pen-windows-app/5-testing.md). It is not part of the benchmark.
using System.Diagnostics;
using Avalonia;
using Avalonia.Controls;
using Avalonia.Input;
using Avalonia.Interactivity;
using Avalonia.VisualTree;

namespace PenShell.Bench;

public sealed class Replay
{
    readonly TopLevel top;
    readonly Pointer pen;
    /// <summary>A pointer id no real device uses, so a live pen and the replay never mix.</summary>
    public int PointerId { get; }
    public int Sent { get; private set; }
    /// <summary>Called when the replay makes the window lose focus (the focusLoss fault).</summary>
    public Action? FocusLost { get; set; }

    public Replay(TopLevel top, int pointerId = 31)
    {
        this.top = top; PointerId = pointerId;
        pen = new Pointer(pointerId, PointerType.Pen, isPrimary: true);
    }

    public static double Now => Stopwatch.GetTimestamp() * 1000.0 / Stopwatch.Frequency;

    Interactive Under(Point at) => top.InputHitTest(at) as Interactive ?? top;

    Interactive Send(RoutedEvent kind, Sample s, Point at, bool contact, Interactive? target)
    {
        var (tx, ty) = Recordings.TiltOf(s.Lean, s.Azimuth);
        bool pressed = contact && kind != InputElement.PointerReleasedEvent;
        var update = kind == InputElement.PointerPressedEvent ? PointerUpdateKind.LeftButtonPressed
            : kind == InputElement.PointerReleasedEvent ? PointerUpdateKind.LeftButtonReleased : PointerUpdateKind.Other;
        var props = new PointerPointProperties(pressed ? RawInputModifiers.LeftMouseButton : RawInputModifiers.None, update,
            (float)(((s.Twist ?? 0) % 360 + 360) % 360), pressed ? (float)s.Pressure : 0, (float)tx, (float)ty);
        var el = target ?? Under(at);
        ulong ts = (ulong)Now;
        RoutedEventArgs e =
            kind == InputElement.PointerPressedEvent ? new PointerPressedEventArgs(el, pen, top, at, ts, props, KeyModifiers.None) :
            kind == InputElement.PointerReleasedEvent ? new PointerReleasedEventArgs(el, pen, top, at, ts, props, KeyModifiers.None, MouseButton.Left) :
            new PointerEventArgs(InputElement.PointerMovedEvent, el, pen, top, at, ts, props, KeyModifiers.None);
        el.RaiseEvent(e);
        Sent++;
        return el;
    }

    static async Task WaitUntil(double at) { double d = at - Now; if (d > 0.5) await Task.Delay(TimeSpan.FromMilliseconds(d)); else await Task.Yield(); }

    public sealed record Outcome(double? DownAt, double? UpAt, int Sent, bool Cancelled);

    /// <summary>
    /// Play one stroke. `contact: false` plays its path hovering. `fast`: each group of readings in
    /// its own task, with no wait (for tests; the benchmark always plays at the recording's timing).
    /// `stopAfterMs` lifts early, at the first reading past that time. `cancelAt` (0 to 1) makes the
    /// window lose focus part-way, as a fault: the pen's capture is cancelled, with no lift.
    /// `beforeUp` runs just before the lift is sent.
    /// </summary>
    public async Task<Outcome> Stroke(IReadOnlyList<Sample> samples, Func<Sample, Point> place, bool contact = true, bool fast = false,
        double stopAfterMs = double.PositiveInfinity, double? cancelAt = null, Action? beforeUp = null)
    {
        var groups = new List<List<Sample>>();
        foreach (var s in samples)
        {
            if (s.T > stopAfterMs && groups.Count > 0) break;
            if (groups.Count > 0 && groups[^1][0].T == s.T) groups[^1].Add(s); else groups.Add([s]);
        }
        double start = Now; double? downAt = null, upAt = null; int before = Sent; Interactive? downTarget = null;
        // During contact, events go where Avalonia would send them: the captured element, or else the down's.
        Interactive? Target() => pen.Captured as Interactive ?? downTarget;
        for (int i = 0; i < groups.Count; i++)
        {
            if (fast) await Task.Yield(); else await WaitUntil(start + groups[i][0].T);
            if (cancelAt is double c && contact && i >= groups.Count * c)
            {
                LoseFocus();
                return new Outcome(downAt, Now, Sent - before, true);
            }
            // Readings that arrived together are sent together, in one task, as a driver delivers them.
            foreach (var s in groups[i])
            {
                if (contact && downTarget == null) { downTarget = Send(InputElement.PointerPressedEvent, s, place(s), true, null); downAt = Now; continue; }
                Send(InputElement.PointerMovedEvent, s, place(s), contact, contact ? Target() : null);
            }
        }
        if (contact)
        {
            var last = groups[^1][^1];
            beforeUp?.Invoke(); upAt = Now;
            Send(InputElement.PointerReleasedEvent, last, place(last), true, Target());
            pen.Capture(null);   // as Avalonia releases a pen's capture when it lifts
        }
        return new Outcome(downAt, upAt, Sent - before, false);
    }

    /// <summary>Hover still at a point for `ms`, a reading every 1/120 s, so the app sees a pen in range before it lands.</summary>
    public async Task Hover(Sample s, Func<Sample, Point> place, double ms = 100)
    {
        double t0 = Now; var at = place(s);
        while (Now - t0 < ms) { Send(InputElement.PointerMovedEvent, s with { Pressure = 0 }, at, false, null); await Task.Delay(TimeSpan.FromMilliseconds(1000.0 / 120)); }
    }

    /// <summary>
    /// The window loses focus mid-stroke (the focusLoss fault): the pen's capture is cancelled, as
    /// Avalonia cancels it when a window is deactivated, so the element that had it receives
    /// PointerCaptureLost; and FocusLost reports the loss of focus.
    /// </summary>
    public void LoseFocus()
    {
        FocusLost?.Invoke();
        pen.Capture(null);
    }
}
