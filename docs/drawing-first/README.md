# KAYAN 13.0.0 | Drawing-first connection authoring

The default connection workspace is the interactive drawing, not the former field/form editor. The original 12.0.0 recipe model and unified geometry/verification engine remain authoritative.

## Workflow
1. Open a joint in the connection generator, then select a physical plate or bolt in the draft.
2. Select a dimension label on the drawing. Existing fixed and projected source dimensions use different colors. Its anchored note opens on the same sheet.
3. Edit a number within the note; pick a source on the drawing ("קשר למידה") or use an explicitly symbolic source if not in the current projection. Add/remove terms, change the arithmetic operator, or add an if/else condition. Each branch shows its current computed value; the active branch is marked.
4. Choose "החל על השרטוט" to commit to the same draft and rebuild actual geometry. Until then, the current drawing remains the committed geometry while the note shows the predicted value. Use the existing check, undo and library-save workflow.
5. The "+ מידה על השרטוט" tool offers actual unique selectable geometry datums of the visible selected plate, including corners, center, applicable hole axes and joint points. Select two references, review the true measured distance and set a control target. This creates a persistent distance constraint with 0.1 mm tolerance, not an arbitrary geometry driver. It is remeasured after subsequent edits and participates in the existing validation gate.
6. Existing expressions, conditional component existence, geometric constraints, drives, limits, and machining equations are represented in drawing annotations, with actual-reference leader lines when possible. Off-view or symbolic references are explicitly identified; unsupported specialized editing opens the original advanced environment.
7. For a valid nested pair of measured spans, the drawing shows the measured overhang segments separately. These are geometric measurements, not assumed allocations of formula constants.

## Boundaries
- Driven dimensions supported by the existing engine can change geometry; user-added arbitrary reference distances are check-only, not a general-purpose new bidirectional CAD solver.
- Some constraints are symbolic or outside the current projection. No false planar measurement arrows are invented.
- Specialized assembly/machining operations retain their dedicated advanced tools, and the previous editing workflow remains available through "עריכה מתקדמת".
- This is drafting/parametric authoring. It does not certify connection resistance or replace engineering design review.
