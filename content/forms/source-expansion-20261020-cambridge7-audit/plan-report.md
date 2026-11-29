# Cambridge 7 Mock eligibility audit

## Plan

1. Verify source SHA256 values and check `mockCandidateReviews` for duplication.
2. Locate answer keys, visually inspect rendered pages, and stop each test at first unsupported group.
3. For key-clean tests, verify same-test Writing/Speaking prompts and inventory audio members, hashes, duration, and format.
4. Record evidence only; do not stage or import unless every requirement is proven.

## Report

- Both source SHA256 values match catalog and supplied hashes. No existing Cambridge 7 review entry found.
- **Test 1:** key scan passes: Listening 1–40 and Academic Reading 1–40 show separate answers without unsupported joint groups. Same PDF contains Writing Tasks 1–2 and Speaking Parts 1–3. **HOLD:** 16 archive tracks have generic CD/track names; no track-to-section content match was verified.
- **Test 2:** first blocker is Listening Q29–30, `IN EITHER ORDER`, key pair A/D, physical PDF p.155, printed p.154.
- **Test 3:** key scan passes: Listening 1–40 and Academic Reading 1–40 show separate answers without unsupported joint groups. Same PDF contains Writing Tasks 1–2 and Speaking Parts 1–3. **HOLD:** audio content-to-section identity remains unverified.
- **Test 4:** first blocker is Listening Q35–36, `IN EITHER ORDER`, key pair meat/cheese, physical PDF p.159, printed p.158.
- ZIP CRC check passed for all 16 members. All are MP3 streams in MP3 files; existing local-content code maps `.mp3` to `audio/mpeg`. No browser playback or live endpoint check performed.
- No test fully qualifies. No candidate or database rows created. Source catalog, source review status, and DB remain untouched. Rights stay local-only; no source text or audio was redistributed.

## Evidence

Exact PDF physical/printed locators, page renders, member hashes, CRCs, durations, and remaining audio identity work are in [audit.json](audit.json). Rendered page evidence is under `tmp/source-expansion-20261020-round6/cambridge7/`.

The 177 low-resolution locator JPEGs remain under `tmp/source-expansion-20261020-round6/cambridge7/key-scan/`; cleanup was blocked by the environment policy. Incidental renders for physical pages 156 and 160 also remain, but blocker findings rely only on the first unsupported group per test.

Audio probe wrote no member data. Failed temp-file attempts left an inaccessible empty directory at `tmp/source-expansion-20261020-round6/cambridge7/audio-probe-tmp/tmpj49xr31w` and an empty Windows temp directory at `C:\Users\ntkdu\AppData\Local\Temp\tmpkdtk0ly4`; cleanup was denied by the environment policy.

