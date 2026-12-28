# JEE/NEET PYQ Test Generator

Build focused practice tests from image-based previous-year questions for JEE Main and NEET.

**[Open the hosted app](https://jee11testgenerator.vercel.app/)**

Choose a class, subject combination, source year, and chapters. Generate a randomized timed or untimed test, answer from the original question images, then review your score and chapter performance.

## At a glance

| Exam | Subjects |
| --- | --- |
| JEE Main pattern | Physics, Chemistry, and Mathematics: 20 MCQs followed by 5 numerical questions each |
| NEET 2026 format | Physics (JEE PYQs), Chemistry (JEE PYQs), Biology (NEET PYQs) |

Classes 11 and 12 are available, with options to combine subjects or use all available subjects.

## Features

- Build a test with a custom question count and chapter selection.
- In custom practice, choose a single subject, any two subjects, PCM, PCB, or all available subjects.
- Start a JEE Main pattern test with 25 questions each in Physics, Chemistry, and Mathematics. Each subject places 20 MCQs first, followed by 5 numerical questions.
- Start a NEET 2026 format test with 45 Physics, 45 Chemistry, and 90 Biology questions.
- Use Full Syllabus Test (FST) or select chapters separately for each subject in an exam-pattern test. The app checks that each selected pool has enough questions of the required type before launch.
- Review the three-hour timer and confirm before a preset test starts. NEET setup discloses the Physics and Chemistry question sources; the current banks use JEE PYQs for those subjects, and NEET PYQs will be added later.
- Preset results show marks, accuracy, attempts, and chapter performance separately for Physics, Chemistry, and Mathematics or Biology. JEE results also break each subject into MCQ and numerical sections.
- The NEET preset follows the 2026 pattern. [NTA currently lists the 2027 pattern as 200 questions, with candidates answering 180 in 200 minutes](https://www.nta.gov.in/exams/neet/); check its information bulletin when released.
- Balance questions across selected chapters based on the available question pool.
- Filter questions by year or use all available sources.
- Set a timer or practise without one.
- Answer single-correct and multiple-correct questions, or enter numerical answers.
- Navigate with the question palette, clear answers, and mark questions for review.
- Report problematic question images or answer keys during a test; reports are saved in Supabase (`public.question_reports`) with local browser fallback, and can be viewed or exported as JSON from the start screen or history.
- Score with the standard **+4 / -1** scheme; unscored questions do not affect the result.
- Review answers, time spent, accuracy, attempt rate, and chapter-level performance.
- Resume an active test or open History to reattempt the same questions in the same order with the original time limit. The browser stores the 10 most recent attempts, each with its own score.
- Choose from light and dark themes.

## Screenshots

### Class selection

![Choose Class 11, Class 12, or both classes](docs/screenshots/class-selection.png)

### Subject selection

![Choose Physics, Chemistry, Mathematics, Biology, or a subject combination](docs/screenshots/subject-selection.png)

### Test setup

![Set question count, timer, and chapter distribution](docs/screenshots/test-setup.png)

### Taking a test

![Answer a previous-year question and navigate with the question palette](docs/screenshots/active-test.png)

### Results and analysis

![Review score, accuracy, and chapter performance](docs/screenshots/results-analysis.png)

### Answer review

![Review submitted answers with the original question images](docs/screenshots/answer-review.png)

## Run locally

The app is a static site and has no build step.

```bash
git clone https://github.com/amantiwatane2009/JEE-TEST-GENERATOR.git
cd JEE-TEST-GENERATOR
python -m http.server 8000
```

Open [http://localhost:8000](http://localhost:8000). A local server keeps image paths and Supabase requests working consistently. On Windows, START_TEST.bat is also available to open the app directly.

## Question data

The browser reads questions from the Supabase public.jee_questions table and combines them with the local banks. If Supabase is unavailable, the app falls back to the locally loaded banks.

The question data expects source_file, question_id, and question columns. The browser uses a Supabase publishable key and read-only access for questions; no service-role key belongs in the client. Question reports submitted during tests are stored in `public.question_reports` (see [supabase/migrations/20261128_question_reports.sql](supabase/migrations/20261128_question_reports.sql)). To connect a fork to its own Supabase project, update supabase-config.js and provide access through the Row Level Security policies in [supabase/migrations/](supabase/migrations/).

The local banks in `data/question-banks/` are the source of truth. `supabase/sync-question-banks.mjs` compares every bank file with the table and reports inserts, content changes, and stale rows. It is a dry run by default; pass `--apply` to write and `--prune` to remove remote rows whose IDs no longer exist locally (use these when a bank is regenerated with new IDs):

```powershell
$env:SUPABASE_SERVICE_ROLE_KEY = "<service-role-key>"
node supabase/sync-question-banks.mjs                    # plan only
node supabase/sync-question-banks.mjs --apply --prune --verify
```

Keep the service-role key in the shell environment only. RLS intentionally blocks writes with the publishable key.

Printed answer keys are transcribed from source PDFs and have not all been independently re-solved. Questions with missing or uncertain keys remain unscored. Import reports record source details and review notes.

## Repository layout

```text
.
├── index.html, app.js, style.css    Static web app
├── supabase-config.js               Browser-safe project configuration
├── supabase-questions.js            Supabase loading and local fallback
├── data/
│   └── question-banks/              Local JavaScript and JSON question banks
├── assets/questions/                Question image crops
├── questions/                       Existing question image files
├── docs/
?   ??? import-qa/                   Per-import QA reports
?   ??? screenshots/                 README screenshots
└── supabase/
    ├── migrations/                  Database policies
    └── sync-question-banks.mjs      Local banks → Supabase sync
```

## Credits

- Physics question PDFs: [Eduniti](https://www.youtube.com/@mohitgoenka99) — [PDF collection](https://drive.google.com/drive/folders/1785MiemoRxcc3o6dto6DKCdEfcW70gO_).
- Chemistry and Biology question PDFs: [ExamGOAL PDF Library](https://pdf.questions.examgoal.com/).

This repository is an independent practice tool. The source PDFs and their content remain attributed to their respective providers.

## Feedback

When reporting an issue, include the exam, subject, chapter, source year, and question number. For answer-key or image issues, include the corresponding import report from [docs/import-qa/](docs/import-qa/).
