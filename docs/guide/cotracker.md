# CoTracker3 (not included)

CoTracker3 is a point tracker by Meta that Pawscript does not contain and cannot use.

Its code and its weights are licensed under [CC BY-NC 4.0](https://github.com/facebookresearch/co-tracker/blob/main/LICENSE.md), which allows non-commercial use only. Pawscript is licensed under GPL-3.0-or-later, which allows every use. The two cannot be combined in one program.

Pawscript follows points with **TAPNext++** instead. It is one of the [needed models](requirements.md#downloads), and [Fusion track](tracking.md) uses it.

## Projects that name CoTracker3

- A project that asks for CoTracker3 is tracked with TAPNext++, and a message says so.
- A run that was made with CoTracker3 still loads and plays. Its source, direction and depth can be changed as in any other run.

## In the source code

The public source does not contain the module that calls CoTracker3, so installing the `cotracker` package alone does nothing. The program still knows the name. If a developer adds a tracker module of that name, it is listed with the mark **Non-commercial only**, because scripts made with it cannot be used commercially.

> **See also:** [Tracking reference](tracking-reference.md), [Install and requirements](requirements.md)
