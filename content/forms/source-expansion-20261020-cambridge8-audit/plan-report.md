# Cambridge 8 Tests 1-4 Mock eligibility audit

## Plan

1. Verify PDF and ZIP hashes; check source-review-status for an existing Cambridge 8 candidate review.
2. Locate answer keys from the book contents, visually inspect key pages, and stop each test at its first unsupported group.
3. Review same-test Writing/Speaking and audio only for key-clean tests.
4. Record local-only evidence. Do not import or change shared status/catalog/DB files.

## Report

- Both source hashes match the supplied hashes and source catalog. No Cambridge 8 candidate review entry exists; both records remain `UNUSED` and `UNREVIEWED`.
- **Test 1:** first blocker: Listening Q16-18, `IN ANY ORDER`, values C/F/G, PDF p.151, printed p.152.
- **Test 2:** Listening key has no unsupported group; first blocker: Academic Reading Passage 2 Q18-19, `IN EITHER ORDER`, values C/B, PDF p.154, printed p.155.
- **Test 3:** first blocker: Listening Q9-10, `IN EITHER ORDER`, values B/E, PDF p.155, printed p.156.
- **Test 4:** first blocker: Listening Q21-22, `IN EITHER ORDER`, values B/E, PDF p.157, printed p.158.
- No test passed the answer-key gate. Writing/Speaking coverage, archive-member codecs/hashes, section identity, and browser playback were not reviewed. No structural source manifest or full form was created.
- Handling remains local-only. No source catalog, review status, or DB changes.

## Evidence

Exact locators and rendered key pages are in [audit.json](audit.json). Key renders live under `tmp/source-expansion-20261020-round7/cambridge8/`. Locator renders include PDF pp.2-7, a PDF p.149 page-number probe, and answer-key pages; the full book was not rendered or OCRed. The actual contents page is PDF p.2.

