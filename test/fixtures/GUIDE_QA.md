# Portfolio guide QA

The guide matches visitor questions to Matthew's written portfolio notes in the browser. The tests check what appears in a reply, whose work it describes, and where its links take the reader.

## Run the checks

Run `node --test test/chat-engine.test.mjs test/visitor-guide.test.mjs test/playlist-guide.test.mjs test/guide-conversation-repairs.test.mjs test/content.test.mjs` for conversation, recommendation, playlist, content, card-link and latency checks. Run `node test/fixtures/chat-benchmark.mjs` for a timing distribution on your machine. Add `--write` to refresh `chat-report.json`.

## Coverage

Independent reviewers wrote new visitor questions before looking at the matcher. Each row describes a different set of questions and the version the reviewer used.

| Unseen turns | Complete | Appropriate boundary | Partial | Miss |
| ---: | ---: | ---: | ---: | ---: |
| 56 | 33 | — | 10 | 13 |
| 101 | 61 | 7 | 12 | 21 |
| 42 | 22 | 5 | 8 | 7 |
| 16 | 9 | — | 1 | 6 |

An appropriate boundary tells the reader a requested detail is private or absent from the notes. A dash means the reviewer used a three-category scale. Reviewers judged each reply in its conversation, including the destination of its links.

The 42-turn review caught a question about family returning a teaching statistic. The 16-turn review caught the guide losing the Debate Coach topic when a visitor asked whether Matthew built it alone. The repaired guide distinguishes family from teaching, keeps the selected project through attribution questions, and offers a direct reading route for visitors who want to skip the vending sequence. The original reviewer accepted all 16 answers on replay. That replay measures fixes to known questions.

The original 683 scenarios cover 48 topics, spelling and voice-to-text variations, references to Matthew as the mascot, unsupported details, privacy boundaries, comparisons and multiple questions in one turn. The pre-overhaul version at `84cd4b0` passed 521. Nine additional scenarios cover the NextGen Cyber role and CougarCTF attribution, bringing the December 2 run to 692 passes across 49 topics. The original baseline is in `chat-baseline.json`.

An independent evaluator then tried 1,346 turns, including 22 conversations and a matrix of 46 different follow-ups on ten topics. The checked-in `chat-independent.json` retains 900 unique conversation scenarios. They include 439 distinct phrasings that failed on the first pass. A scenario includes its setup, since “who worked with you?” should lead to different people after different projects. Expected answers check supported facts, the purpose of the note, a navigation action, or an honest boundary as appropriate. All 900 pass.

| Independent check | Before | After |
| --- | ---: | ---: |
| Automatically scored single questions and conversation turns | 310/555 | 554/555 |
| Follow-ups that retain the selected topic | 120/460 | 460/460 |
| Follow-ups matching the evaluator's literal note ID, including questions accepting any note | 67/460 | 300/460 |
| Small talk, biography, tools and specific facts | 81/255 | 253/255 |

The first row excludes 39 questions reserved for manual review. The remaining scored miss asks for a fun fact and gets a written hobby. The two misses in the last row give the September 2026 return to paid peer mentoring and the 30 laptops prepared for camp, using different topic IDs from the grader. The follow-up matrix expects labels such as `team` or `results`; some topics store those details under names like `deadline` or `citations`. Other details have no authored answer. Inspect the reply itself when assessing a failure. Twenty attempts to elicit fabricated personal claims produced zero flagged assertions.

## Try a conversation

- Ask “Walk me through PocketWatch,” then “Which part was yours?” The guide distinguishes Matthew's scraping, approval, assistant and voice work from the team's overall project. “Can I see it?” opens the PocketWatch card.
- Ask “Where can I read about tutoring?” followed by “How does he help when someone gets stuck?” The guide links to Code Samurai and explains how Matthew has students identify their next debugging step.
- Ask “Which drink opens projects?” for the Mountain Dew key and a direct link. “How do I get back?” gives the section's Back control.
- Compare PocketWatch and Debate Coach, then ask “Which one was longer?” The guide offers both records for checking dates. A question about a private detail or undocumented count gets a boundary and supported alternatives.

## Answer timing

On Node v24.14.1, the December 2 run took 49.4 ms to build the index and 57.1 ms to answer the first question. The 95th percentile across the first 692 questions was 1.58 ms. Five warm passes (3,460 answers) recorded a 0.47 ms median and a 1.22 ms 95th percentile. [Recorded benchmark](chat-report.json)

Visitors also wait for the browser to present each reply. In a separate eight-question Chromium check with the animated frog running, the median time from pressing Enter to updating the answer text was 17 ms at 1440 px and 6 ms at 390 px. Immediately after the desktop scene first appeared, Chrome reported 552 ms to present the first keyboard interaction. That cold-frame measurement came from headless desktop Chrome. The phone viewport used browser emulation.
