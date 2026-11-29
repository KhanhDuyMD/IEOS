# Cambridge 9 Tests 1-4 Mock eligibility audit

## Plan

1. Verify source paths and SHA-256 against content/source_catalog.json.
2. Check current candidate review names and duplicate names in content/source-review-status.json.
3. Screen each test at its first key group the scorer cannot represent.
4. Review same-test Writing/Speaking and archive audio only for key-clean tests.
5. Keep candidate status HOLD unless every required gate has evidence.

## Report

- PDF and ZIP hashes match the supplied hashes and source catalog. Both source records were UNUSED and UNREVIEWED in the initial snapshot; parent later recorded the four NO-GO reviews. Source usage remains UNUSED. The first status snapshot had 55 candidate reviews; a later snapshot had 59 and added Cambridge 9 Tests 1-4 as NO_GO_SCORER_CANNOT_REPRESENT_ORDER_FREE_GROUPS. Current names have no duplicates. This audit did not edit source-review-status.json.
- The supplied PDF has no contents page before Test 1: physical p.1 is the cover and physical p.2 starts Test 1 at printed p.10. Answer-key pages show printed page = physical page + 8.
- **Test 1:** first blocker: Listening Section 2 Q19-20, IN EITHER ORDER, values A/E; physical p.144, printed p.152.
- **Test 2:** Listening key p.146 has no unsupported group; first blocker: Academic Reading Passage 1 Q11-12, IN EITHER ORDER, values A/C; physical p.147, printed p.155.
- **Test 3:** Listening key p.148 has no unsupported group; first blocker: Academic Reading Passage 2 Q18-22, IN ANY ORDER, values A/D/E/F/J; physical p.149, printed p.157.
- **Test 4:** first blocker: Listening Section 1 Q5-6, IN EITHER ORDER, values B/E; physical p.150, printed p.158.
- Each test fails the current scorer gate. No test reached same-form Writing/Speaking review or archive section-file/codec/hash inventory. Audio-content identity and browser playback remain unverified. Primary audit normalizes the overall disposition to **NO-GO for the current scorer**, consistent with all four test results.
- No structural manifest, full form, DB row, catalog change, or source-review-status change.
- Handling remains local-only; no source page or passage was copied into this report.

## Evidence

Exact locators and individual key renders are in [audit.json](audit.json). Rendered key pages live under tmp/source-expansion-20261020-round8/cambridge9/. PDF and archive hashes were computed from the exact catalog paths.

## Method note

An initial locator batch opened pre-existing parent-key-review images, including non-key physical pp.3 and 143 and key p.145 after the Test 1 blocker. No group from those extra pages informed the recorded first-blocker decisions; the Test 1 exception is recorded in audit.json. No full-book rendering or OCR was run.
