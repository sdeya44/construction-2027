# 9.2.0 QA
- TypeScript and modular/single-file Vite builds: successful. Vite retains existing large-chunk/browser externalization warnings.
- Vitest full suite: 66 test files passed, 2 skipped; 1024 tests passed, 156 skipped, 0 failed. Includes 4 new catalog curation and selection policy tests. Skipped tests are not claimed as passed.
- Offline Chromium acceptance: archive and restore built-in connection; favorite and manual-only setting; persistence across reload; existing joints unchanged in actual saved project; imported company definition, duplicated and permanently deleted copy, archived/restored original; downloaded preferences; no page errors.
- Offline Chromium regression: three connection workspaces, shared catalog, learned-rule draft and apply/save; profile families, sizes, filter and actual model changes. No page errors.
- External CAD service was not run. This upgrade is catalog management, not structural verification. Geometry, connection formulas and fabrication/export gates have not been newly certified. 
- The first full test run exposed an unapproved direct download call for the new preferences backup. It was moved to the existing approved library download route, then builds and the complete suite were rerun successfully.
