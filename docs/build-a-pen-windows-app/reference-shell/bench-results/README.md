# Benchmark results

Result files of [the benchmark](../../../painting-app-ui/shell-spec/benchmark.md) run on the demo app behind this shell.

| File | What it is |
| --- | --- |
| `2026-12-15-demo-2B-headless-software.json` | Every workload, one trial, in Avalonia's headless platform on a shared Linux container, Debug build, with the runner's own 60 Hz tick. **Not a hardware result:** it shows the runner works and what its file looks like. Every stroke committed exactly once; every late frame was put below the app (the container and the headless tick), whose own work stayed at a few milliseconds a frame at most (p95 3.2 ms) |

A speed result comes from a Release build in a real window on real hardware, with `--bench`.
