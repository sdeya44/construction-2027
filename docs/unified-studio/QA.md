# QA | 10.0.0
Executed against the 10.0 source and offline single-file build.

- TypeScript check and both single-file and modular production builds: passed.
- Full Vitest suite: 67 files passed, 2 skipped; 1,029 tests passed, 156 skipped (not counted as passes).
- Prior regression E2E scripts on 10.0 before final presentation polish: cad-workspace.py, connection-studio.py, unified-library.py passed. Validated numeric edits and undo, plate creation, drawing labels and multiple views, equation discovery and commit, draft isolation, unified library, archive/restore and incompatibility rejection.
- New acceptance test tests/e2e/unified-studio.py passed: shared tree and search, resizable adjacent reference, measured plate view, graph, eligible smart tools, study, return to unchanged draft, shared assembly solver (6/6), 7 physical plates, 16 bolts, intent and library return, real slot subtraction, common tree selection, clearance edit/undo, checked recipe download, zero page errors.
- Final change was CSS only (prevent inherited project grid from constraining results). Rebuilt both targets and checked actual final standalone in Chromium: result content occupies 961.9 of 977.9 px (98.36%), no page errors.
- Source diff versus 9.4 limited to App.tsx, app.css, ArchitectStudio.tsx, AssemblyPro.tsx, IntentStudio.tsx, plus release metadata, docs and the new test. Engineering engine and catalogs unchanged.
- Build warnings (not runtime failures): externalized node:module for manifold-3d and large modular JS bundle.
- Not a complete engineering certification. Existing skipped tests and unsupported geometry/strength coverage remain. Desktop-focused testing, no full mobile/resolution matrix.

Raw logs in qa/. The new E2E script requires local Playwright and Chromium; see its source for the executable path. 
