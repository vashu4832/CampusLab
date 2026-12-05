# Evaluation and grading

Faculty create subject-level rubrics under a published practical. Draft criteria have a name, instructions, maximum marks and percentage weight. The weights must total 100 and criterion names must be unique. Published rubrics remain available across assignments of the same subject. The server computes points as the sum of each criterion's fractional score multiplied by its weight, scaled to the sum of criterion maxima and rounded to two decimals.

Open a submission receipt to grade it. Saving, finalizing, publishing or requesting resubmission appends a revision. Supply the last observed revision to prevent stale writes. Publishing copies finalized marks and feedback. A new draft can reopen an evaluation. Students can read their published revisions and resubmission requests. Private evaluator notes are projected out of student responses. Resubmission requires feedback, a remaining attempt and an open assignment.

Faculty can attach immutable test plans to browser and hybrid assignments. Explicitly requesting a run records the submitted attempt and selected plan. A separate host worker claims queued records in PostgreSQL. It checks the stored snapshot hash, stages the project in a new network-isolated, non-root container per test and invokes the fixed toolchain entry point. Opaque uploaded attachments are never executed. The worker keeps expected outputs outside the container, compares normalized stdout on successful exit, and records case marks, stderr, elapsed time and available cgroup peak memory. A case has a 10-second execution deadline and capped output. Worker results inform the faculty decision. Grades require explicit publication.

Supported convention-based entry points are main.c, main.cpp, Main.java, main.py, query.sql, app.js and index.php. Web checks exercise JavaScript using Node. Browser rendering and visual CSS comparison need separate tests.

## API

All paths below use the authenticated institution prefix.

| Method | Path | Purpose |
| --- | --- | --- |
| GET, POST | /subjects/:subject/rubrics | List and create scoped rubrics |
| PATCH | /rubrics/:id | Edit or publish an authored draft |
| GET, POST | /practicals/:id/attempts/:attempt/grades | Read permitted history or append a faculty evaluation |
| GET, POST | /practicals/:id/test-plans | List or create faculty-defined tests |
| GET, POST | /practicals/:id/attempts/:attempt/runs | Inspect results or queue an isolated evaluation |

The additive migrations 202612050001_grading and 202612050002_test_runs introduce rubric, grade revision, test plan and run records. Composite foreign keys enforce institution and attempt ownership. A partial unique index prevents simultaneous active runs on one receipt.

Faculty review queue requests support page, subject, batch, student name, state and chronological order. GET /teaching-batches lists batch parents of the faculty member's assigned subjects. GET /review-queue returns a page of receipts with the latest grade state. The Desktop portal can show saved UTF-8 source from authorized workspace snapshots as escaped text. Binary and larger files remain available as downloads.

Migration 202612050004_review_indexes adds reverse subject-grant lookup, chronological tenant receipt lookup and upload-rate indexes. PostgreSQL also enforces immutable published rubrics and test plans, immutable grade history and marks within the stored maximum.
