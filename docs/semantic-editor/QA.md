# 12.0.0 QA and release verification
Base: 11.0.0 Visual Constraints, local complete source; no new solver or second library.
Modified only the authoring/presentation adapter, UI, styling, version and tests; geometry, production gates and recipe serialization are unchanged.

## Functional requirements and acceptance
- Source names, actual source values and known source units are shown for formulas. Unknown names remain explicitly identified as variables, without guessed units.
- Visual authoring uses a bounded expression tree and the existing evaluator. It does not evaluate arbitrary JavaScript. Comparisons and if/else have an explicit current value and branch.
- Complex existing expressions can be inspected with engineering names and edited in advanced text mode, with no silent conversion of an existing definition.
- Numeric result preview is distinct from the committed physical dimension. Commit rebuilds the existing draft. Export requires its pre-existing validation gates.
- For model-driven geometry only pre-solve inputs are offered. The original constraint trial and transaction logic remain in force.
- No automatic engineering verification, unit/dimension algebra, or new standards checks are claimed; unknown or mixed units still require engineering judgment.

## Code tests (before final UI-only refinements)
69 passed test files, 2 skipped; 1055 passed individual tests, 156 skipped. New engineering-language suite: 21 cases, including exact round-trip evaluator parity, conditional threshold and errors. The last UI refinements are separately typechecked and built.

## Browser workflow checks
- Semantic dimensional formula 300 + 80 + 80 creates actual height 460; highlights source on drawing; conditional changes real height to 455; raw optional; checked definition exported.
- Component existence condition hides a physical new plate when false and restores it when true.
- Visual constraint conflict is rejected, old revision not changed; visual axis selection, linked angle trial, acceptance and export.
- Unified studio: same reference, library, adaptation, graph, simultaneous assembly rank 6/6 with 7 plates and 16 bolts, real slot subtraction and undo/export.
- CAD workspace: non-overlapping tested labels, physical profile selection, actual dimension edit/undo, new plate/undo, split, full drawing and four views, library.
- Final logs in this directory. The regression checks cover these tested examples, not all connection recipes or all possible formula/constraint combinations.

## Limitations
The builder supports bounded basic arithmetic, relational operators and conditional calculations. Function calls and nested/complex formulas may need advanced mode. The solver is unchanged and does not infer a structural solution from text. Existing units, valid ranges, stability, strength and manufacturing checks are not enhanced in this release. The app builds with a known Vite browser-externalization/chunk-size warning; offline Chromium tests were used to validate real interaction on the specified examples.
