"""Adapts the earlier browser verifiers to the Phase 5.2 review screens.

The verifiers of Phases 4.3, 5 and 5.1 are run unchanged except for the selectors and labels that
Phase 5.2 renamed or moved. Every rule names the file it applies to and must match at least once,
so a rule that no longer applies fails loudly instead of being skipped. What a verifier checks
(stored data, requests, hashes, privacy, layout limits) is not changed, with one exception from the
final review: recording with the earlier OPIc drill was retired on the user's decision, so the three
places that recorded with it are cut or pointed at the current OPIc workspace (see `cuts` below).

usage: adapt.py <source.mjs> <output.mjs> <output root for screenshots>
"""
import sys

source, target, root = sys.argv[1:4]
name = source.split("/")[-1]
phase = source.split("/")[1]
text = open(source, encoding="utf8").read()

OPEN = "await p.evaluate(() => document.querySelectorAll('#interview details').forEach((d) => (d.open = true)));\n"
rules = {
    # The feedback tab is one ordered column instead of a grid.
    ("phase4.3", "immediate.mjs"): [
        (".review-grid h2,audio,#controls button", ".review-flow .said h2,.review-flow .focus h2,.replay audio,#controls button"),
        ("['내가 확인한 전사', '핵심 오류', '교정 문장', '추천 답변', \"I don't drive.\"]",
         "['확인한 전사', '핵심 피드백', '교정한 문장', \"I don't drive.\"]"),
        (".review-grid", ".review-flow"),
    ],
    ("phase4.3", "confirm.mjs"): [('#data :text("내가 확인한 전사")', '#data :text("확인한 전사")')],
    ("phase4.3", "returning.mjs"): [(".review-grid", ".review-flow")],
    # Not a Phase 5.2 change: Frontend V1 (cfdb88f, after the Phase 5.1 run) already hides the metric
    # picker while there is nothing to chart. before/empty-growth-*.jpg shows the same on b6305f3.
    ("phase4.3", "flow.mjs"): [
        ("await matrix(touch, 'empty-growth', '#repeat,#metric');", "await matrix(touch, 'empty-growth', '#repeat');"),
        # Phase 6.1: the guide starts on TOEIC, so the input modes need a Korean speaking entry.
        ("  await touch.tap('#next');\n  await touch.tap('[data-input=avatar]');",
         "  await touch.tap('[data-kind=interview]');\n  await touch.tap('#next');\n  await touch.tap('[data-input=avatar]');"),
        # Interview coaching now asks for the role and lets the learner pick questions instead of naming a
        # session. The same touch and keyboard path is followed, and both new steps are measured as well.
        ("  await touch.waitForSelector('#project-name');\n  await touch.tap('#scenarios button:first-child');\n"
         "  await touch.press('#project-name', 'Enter');\n",
         "  await touch.waitForSelector('#role');\n"
         "  await matrix(touch, 'interview-apply', '#start-session,#prev-step,#role');\n"
         "  await touch.fill('#role', 'QA');\n  await touch.press('#role', 'Enter');\n"
         "  await touch.waitForSelector('#question-list li');\n"
         "  await matrix(touch, 'interview-questions', '#start-session,#prev-step,#question-list textarea');\n"
         "  await touch.tap('#start-session');\n"),
    ],
    # Guests already see the guide on the home page; the header link is hidden for them and the help icon remains.
    ("phase4.3", "screens.mjs"): [
        (".review-grid", ".review-flow"),
        ("guest.click('.home header .link')", "guest.click('.help')"),
        # Final review: the earlier OPIc drill has no start screen any more. The same page now shows a saved
        # answer, so the account gets the answers that b6305f3 stored (legacy-seed.mjs) and the page is
        # measured with one of them open.
        # They are removed again before the other screens, whose expectations assume the original records.
        ("  for (const [name, path, selector] of [\n    ['toeic', 'toeic.html', '.prompt'],",
         "  {\n    const kit = await import('../tests/kit.mjs');\n    await kit.seedLegacy(p);\n"
         "    await p.goto(root + 'english.html?exam=opic&legacy');\n    await p.waitForSelector('#player audio', { timeout: 6000 });\n"
         "    await shots(p, 'opic');\n    await kit.clearLegacy(p);\n  }\n"
         "  for (const [name, path, selector] of [\n    ['toeic', 'toeic.html', '.prompt'],"),
        ("    ['opic', 'english.html?exam=opic', '#actions button'],\n", ""),
    ],
    ("phase4.3", "workspace.mjs"): [
        (".review-grid", ".review-flow"),
        ("await click('.home header .link');", "await click('.help');"),
        # Phase 6.1: the menu is split into English exams, Korean speaking and records.
        ("locator('.site-nav nav a').count(), 4)", "locator('.site-nav nav a').count(), 6)"),
        ("await click('.site-nav nav a:first-child');", "await click('.site-nav nav a[href$=presentation]');"),
        # The question strip marks the current question; the separate "QUESTION n / 11" label was removed.
        ("assert.match(await p.innerText('.options strong'), /3 \\/ 11/);", "assert.equal(await p.innerText('.strip [aria-pressed=true]'), '3');"),
        # Final review: the earlier OPIc drill does not record, so it has no recording to guard. The leave
        # guard of the current OPIc workspace is checked by the Phase 5 privacy and loop verifiers.
        ("    ['english.html?exam=opic', '#actions button', 'recording'],\n", ""),
    ],
    # A mock answer reopens as a one-question drill and the button now says so.
    ("phase4.3", "journey.mjs"): [("await choice('답변', 4);\n  await click('다시 연습');", "await choice('답변', 4);\n  await click('이 문항 연습');")],
    # OPIc: the transcript editor and the raw measurements are disclosures, closed unless a check is needed.
    ("phase5", "loop.mjs"): [
        ("await p.waitForSelector('#transcript', { timeout: 120000 });", "await p.waitForSelector('#transcript', { timeout: 120000, state: 'attached' });\n  " + OPEN),
        ("await p.getByText(/확인한 전사/).waitFor({ timeout: 90000 });", "await p.getByText('확인한 전사', { exact: true }).first().waitFor({ timeout: 90000 });\n  " + OPEN),
        ("await p.getByText('과제별 근거 후보').scrollIntoViewIfNeeded();", "await p.getByText('분석 근거 · 과제별 인용').scrollIntoViewIfNeeded();"),
    ],
    ("phase5.1", "review.mjs"): [
        ("await p.waitForSelector('#transcript');", "await p.waitForSelector('#transcript', { state: 'attached' });\n    " + OPEN),
        ("await p.getByText(/녹음과 대조할 구간/).waitFor();\n      assert.match(await p.innerText('main'), /초 “Suit/);",
         "await p.getByText(/인식이 불확실합니다/).waitFor();\n      assert.match(await p.innerText('.spoken .unsure >> nth=0'), /Suit/);"),
        ("p\n      .getByText(/확인한 전사 ·/)\n      .first()\n      .waitFor();", "p.getByText('확인한 전사', { exact: true }).first().waitFor();"),
        ("assert.equal(await p.getByText(/녹음과 대조할 구간/).count(), 0);", "assert.equal(await p.locator('.spoken .unsure').count(), 0);"),
    ],
    ("phase5.1", "compare.mjs"): [
        ("await p.getByText('핵심 오류와 확인할 점', { exact: true }).waitFor();", "await p.getByText('핵심 피드백', { exact: true }).waitFor();"),
        ("assert.match(await p.innerText('#data'), /초 “job/);", "assert.match(await p.innerText('.spoken .unsure >> nth=0'), /job/);"),
        ("await p.getByText('내가 확인한 전사 · 텍스트 분석', { exact: true }).waitFor();", "await p.getByText('확인한 전사', { exact: true }).first().waitFor();"),
        ("assert.equal(await p.getByText(/녹음과 대조할 구간/).count(), 0);", "assert.equal(await p.locator('.spoken .unsure').count(), 0);"),
    ],
}
# Final review: recording with the earlier OPIc drill was retired. The scenario that drove it is cut from the
# copy; saved answers, recovery of a saved recording and the earlier TOEIC drill (same page code, free and
# timed recording, 503 and reload) are verified by artifacts/phase5.2/tests/legacy.mjs.
cuts = {
    ("phase4.3", "flow.mjs"): [(
        "  const { p, trace } = await setup(b);\n  await p.goto(base + 'english.html?exam=opic');\n",
        "  console.log('PASS question audio, OPIc manual, 503/reload, single-question mode, compare');\n  await p.close();\n",
        "  console.log('RETIRED earlier OPIc drill recording, see artifacts/phase5.2/tests/legacy.mjs');\n",
    )],
}
for start, end, new in cuts.get((phase, name), []):
    if text.count(start) != 1 or text.count(end) != 1:
        sys.exit(f"adapt: cut no longer applies in {source}: {start[:60]!r}")
    text = text[: text.index(start)] + new + text[text.index(end) + len(end):]
for old, new in rules.get((phase, name), []):
    if old not in text:
        sys.exit(f"adapt: rule no longer applies in {source}: {old[:60]!r}")
    text = text.replace(old, new)
# Screenshots and evidence of the copy go to the Phase 5.2 working folder, never to the older phases.
if phase == "phase4.3":
    text = text.replace("artifacts/phase4.3/", root + "/")
    # No scenario may still expect to record with the earlier OPIc drill.
    if "exam=opic" in text.replace("english.html?exam=opic&legacy", ""):
        sys.exit(f"adapt: {source} still opens the OPIc page")
text = text.replace("artifacts/phase5/screens/", root + "/screens/")
text = text.replace("dir + 'screens/", "'" + root + "/screens/").replace("d + 'screens/", "'" + root + "/screens/")
open(target, "w", encoding="utf8").write(text)
