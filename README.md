# Course Canary

*One place to see what’s due, what changed, and where to submit.*

**[Try the live demo →](https://ericxmlin.github.io/CourseConary/)** Open it in a browser on your phone or computer. You don’t need to sign up, install Node.js, connect a school account, or set up an API key.

When is tonight’s coding assignment due? How much extra time did your instructor give you for that project? Where’s tomorrow morning’s midterm? Take the **Quick tour** to find the answers across three fictional courses and seven tasks. Edit deadlines, check off tasks, and explore the calendar. Your changes stay in this browser, so you can pick up where you left off after a refresh.

[![Open the interactive demo. The desktop Today view shows two tasks due tonight, the next exam, a monthly calendar, and a deadline change.](docs/images/today.png)](https://ericxmlin.github.io/CourseConary/)

[Three-minute tour](#three-minute-tour) · [Add your own courses](#add-your-own-courses) · [Try an import and a deadline change](#try-an-import-and-a-deadline-change) · [Try a syllabus and grade forecast](#try-a-syllabus-and-grade-forecast) · [Run locally](#run-locally) · [Set up private integrations](docs/v3.md) · [Development and deployment](#development-and-deployment) · [Limitations and roadmap](#limitations-and-roadmap)

| What you want to do | Public demo and local planner | Private deployment |
| --- | --- | --- |
| Track coursework | Edit tasks, open course shortcuts, import calendar files and paste announcements | Also connect permitted websites and private Canvas calendar feeds |
| Plan your semester | Review a syllabus from text or PDF, try grade scenarios and schedule study sessions | Also load permitted public syllabus URLs and optionally use your own AI key |
| Keep up with changes | Review updates and reminders in the app | Also use a sync account, scheduled checks, optional Web Push and institution-approved Canvas OAuth |

GitHub Pages serves the demo as static files. Use fictional data there. The [private deployment guide](docs/v3.md) explains which features need a server, credentials or school approval.

## Three-minute tour

Course Canary brings course links, assignments, exams, and grade targets into one planner. The interface is in English, and the steps below use the labels you’ll see in the app.

The [live demo](https://ericxmlin.github.io/CourseConary/) opens on **Today**. Select **Quick tour** at the top of the page to jump to any of these three examples, or explore on your own.

| Question | What to try |
| --- | --- |
| What’s due first tonight? | Open **Lab 3: Binary Search**. Compare **Due** with **Late cutoff**, then check **Marked complete by me**. Return to **Today** to see what’s next and how your reminders have changed. |
| Which deadline moved? | Select **What changed?** or tap the bell in the upper right. Find **Sorting Visualizer** under **Recent changes** and compare the original and updated deadlines. |
| Where’s tomorrow’s exam? | Select **Find the exam room** to jump to the day of the exam. Open **MATH 201 · Midterm Exam** to see the start and end times, the chapters to review, and the location in Newton Hall, Room 204. |

Check off the rest of today’s tasks to see the canary celebrate. Refresh the page. Your checkmarks will still be there, and the celebration won’t replay. Uncheck a task to put it back on your to-do list.

<p align="center">
  <a href="docs/images/today-mobile.png"><img src="docs/images/today-mobile.png" width="31%" alt="The mobile Today view shows the next task and a deadline change."></a>
  <a href="docs/images/reminders.png"><img src="docs/images/reminders.png" width="31%" alt="The Reminders panel lists upcoming tasks and the old and new deadlines for a project."></a>
  <a href="docs/images/agenda.png"><img src="docs/images/agenda.png" width="31%" alt="The mobile agenda in dark mode shows the midterm time and room."></a>
</p>

The screenshots use fixed dates. The live demo builds a sample week using your device’s date and time zone on your first visit. If you return a few days later, some tasks may be overdue.

- **Reset demo** creates a fresh sample week starting today. It clears your edits and checkmarks on the sample tasks.
- **Clear demo** removes the fictional courses, tasks, and deadline history. Refreshing won’t bring them back. To start over, choose **Try demo** on the welcome screen or in **Settings**.
- Both options preserve courses and tasks you created or imported separately. Sample courses also lose any syllabus, grade scenarios and study plans you added to them. Use fictional data in the public demo.

## Add your own courses

Open **Courses → Add course** to save the official website, assignment list, schedule, Canvas and Gradescope links. Set the course time zone for deadlines and study sessions. Open the course to see its **Overview**, **Assignments**, **Syllabus**, **Grades** and **Sources**.

A shortcut opens its destination immediately. To authorize checks on a private deployment, sign in and connect a source on a non-demo course under **Sources**. There you can check the last successful refresh, review possible matches, select **Sync now** or disconnect while keeping existing tasks. See [website checks](docs/v3.md#course-websites), [calendar subscriptions](docs/v3.md#canvas-calendar-feeds) and [Canvas OAuth](docs/v3.md#canvas-oauth).

### Create your first task

1. Go to **Courses → Add course**. Enter the course code and name, then choose a color you’ll recognize on the calendar. You can also select **Add task** and choose **+ New course** under **Course**.
2. Choose **Assignment**, **Quiz**, **Project**, **Midterm**, or **Final**. Enter a title and date. For exams, add the start and end times and a room or meeting link. For assignments, you can record a separate cutoff for late submissions.
3. Paste the link to your instructor’s directions into **Source URL** and the link to the submission page into **Submission URL**. This lets you keep Canvas instructions and a Gradescope submission link together.
4. Save the task, then select its title to see notes, sources, and deadline history. Choose **Edit task** or **Delete** to make changes. Before deleting a course, move or delete its tasks.

**Using Gradescope?** In **Courses → Sources**, choose **Add Gradescope assignment** for manual entry. Keep the original instructions and the submission page together. Canvas-linked assignments show the data that Canvas provides. Direct Gradescope sync is unavailable. Check Gradescope for individual changes, late deadlines and receipts.

**Using desktop Chrome?** [Download the optional extension](https://ericxmlin.github.io/CourseConary/course-canary-extension.zip) and follow the [pairing instructions](extension/README.md). When you visit a paired course page, it requests a check of that source. Pairing requires a private deployment and a connected course. You can use the planner on any device without it.

**Check the submission receipt on your school’s platform.** The app shows **Go to submission** only when it has a submission URL. Checking a task off records your own progress. An authorized Canvas connection can show the submission status Canvas reports when available. You still submit your work on the original platform. Platform links in the demo are examples only.

### Find tasks and manage reminders

| Where to look | What you can do |
| --- | --- |
| **Today** | See what’s next and how much time you have. The list groups tasks into **Overdue**, **Today**, **Tomorrow**, and **Upcoming** (two to seven days from today). Completed tasks appear separately. Open **All courses** to filter by course. |
| **Assignments** | Find completed tasks and deadlines beyond the next seven days, including imports that fall outside the **Today** view. |
| **Calendar** | Start with a week on desktop or a daily agenda on mobile. Switch between **Day** and **Week**, choose a date, or select **Today** to return to the current date. On desktop, you can also open a day from the small monthly calendar on **Today**. |
| **Reminders** (bell icon) | Check upcoming deadlines and recent changes. Completed tasks, overdue tasks, and tasks without a specific time won’t trigger timed reminders. |
| **Settings** | Follow your system theme or choose light or dark mode. Set reminders for 15 minutes, 1 hour, 3 hours, 1 day, 3 days, or 1 week before a deadline. Select as many as you like or clear them all to turn reminders off. |

By default, reminders appear one day and one hour before a deadline. Each task appears only once at a time. If the deadline changes, the app recalculates reminders from the new time. The local planner and demo show reminders in the app. **Closed-page notifications** require a private server running the worker, a supported push service and your permission. [Scheduled checks and Web Push](docs/v3.md#scheduled-checks-and-web-push) have separate controls.

## Try an import and a deadline change

Both examples use the same lab assignment. Choose **Clear demo** first if you want to keep the sample week out of the way. You’ll find **Import** in the sidebar on desktop and at the top of the page on mobile.

### Move a Friday deadline to Sunday

1. Open **Import → Calendar file** and select [Download sample calendar](https://ericxmlin.github.io/CourseConary/sample.ics). You can also find the file in the repository at [public/sample.ics](public/sample.ics).
2. Choose the file, leave the source name set to `Canvas`, and select **Preview import**. Check the course (**CS 101**), title (**Lab 3**), and time. Add a personal note and select **Confirm import**. For files with multiple events, you can correct or skip each one. The app saves the batch at the last step.
3. Import the file again with the same **Calendar source**. The preview should say **Existing event**. After you confirm, you should still have just one task. You can rename the file because Course Canary matches the source name and event UID.
4. Open the downloaded copy in a plain text editor. Change only the line below, leaving the UID and everything else intact. Save it as an `.ics` file and import it again.

```diff
-DTSTART;TZID=America/New_York:20261225T180000
+DTSTART;TZID=America/New_York:20261227T180000
```

The preview shows **Previous** and **Imported** together. Confirm the change, then check the task, calendar, and deadline history. Your note and completion status carry over.

In New York, the deadline moves from Friday at 6 PM to Sunday at 6 PM. In Beijing, those same times fall on Saturday and Monday at 7 AM. Events with only a date display **Time TBD**. The app leaves the time blank until you supply it.

### Merge an announcement from another platform

Go to **Import → Announcement** and paste this example.

```text
CS 101 Lab 3 is due December 27, 2026 at 7:30 PM EST.
```

Enter `https://example.edu/submit/lab3` in **Source URL**, check **This is also the submission link**, and select **Preview import**.

Under **Possible duplicate**, choose the Lab 3 you just imported. Compare the announcement with the old and new deadlines, then confirm the date and time you want to use. Save and reopen the task to find both the original instructions and the new submission link. If two assignments happen to share a title, choose **Keep as a separate task**. The example URL doesn’t accept submissions.

## Try a syllabus and grade forecast

1. Open **Courses → CS 101 → Syllabus** in the demo. Select **Load example syllabus**, then **Extract locally**. For your own course you can paste the [same fictional syllabus](tests/fixtures/syllabus.txt), upload a text-based PDF or choose **Manual setup**.
2. Compare the draft with the syllabus. Homework counts for 40%, the midterm and final each count for 30%, and an A starts at 89%. Check both exam dates, edit any details, then choose **Confirm and apply** to open **Grades**.
3. Enter **95** as your actual Homework score and choose **A** under **Target scale**. Leave the exams blank. You need an **85% weighted average** across both exams.
4. Enter **80** as your predicted midterm score and lock the estimate. You now need **90% on the final**. Name the scenario and choose **Save scenario**. Use **Reset estimates** to compare with the original projection. Your actual Homework score stays at 95.

Open **Overview → Study plan** to reserve time for these exams. Enter availability, classes, sleep and breaks, then confirm how many minutes each task needs. Lock sessions you want to keep as deadlines move. The [worked examples](docs/v3.md#grades-and-study-planning) cover real zeros, points-based courses and a plan with too little time. All of these calculations work without AI.

## Run locally

Use [Node.js 24 LTS](https://nodejs.org/) and [Git](https://git-scm.com/). You’ll need an internet connection to install dependencies the first time.

```sh
git clone https://github.com/ericxmlin/CourseConary.git
cd CourseConary
npm ci
npm run dev
```

Open the address printed in your terminal, usually [http://localhost:3000](http://localhost:3000). On first launch, the local app offers **Import calendar**, **Add manually**, and **Try demo**. The page refreshes as you edit the code. Press Ctrl+C to stop the server.

For account sync and live sources, follow the [private setup instructions](docs/v3.md#private-deployment) to create a protected `.env`. Run `npm run api` and `npm run worker` in two additional terminals from the same directory. The app can run locally without either service.

### Install the app and use it offline

You can install the live demo directly. To test installation and offline access locally, stop the development server and start a production build.

```sh
npm run build
npm start
```

Open the app over HTTPS or on localhost. If your browser supports installation, use **Settings → Install Course Canary** or the browser menu. On iPhone or iPad, open Safari and select **Share → Add to Home Screen**.

On your first visit, stay online while the browser caches the app’s files. Then disconnect and refresh. You can view and edit local records offline. Account data, remote checks, external pages and AI requests need a network connection.

### Storage and privacy

The local planner and demo each use a separate IndexedDB database in your browser. Local records stay on that device. Clearing site data, closing a private window, or switching browsers can leave you without access to your records.

On a trusted private deployment, **Settings → Sync account** opens a separate server workspace. You can preview local data and copy it into an empty account without deleting the originals. Sign out to return to your local planner. **Export planner without demo records** saves a plaintext JSON file. Keep it private. See [storage, backups and rollback](docs/v3.md#storage-backups-and-rollback) before upgrading.

The public demo shares a browser origin with other GitHub Pages projects under the same account. Use sample data there. Never commit private calendar subscription links, school credentials, real grades, or student information to this repository.

## Development and deployment

### Project structure

| Area | Files and responsibilities |
| --- | --- |
| Navigation and editing | [app/page.tsx](app/page.tsx) handles navigation, dialogs, and saves. The [components directory](components) contains the dashboard, courses, calendar, import review, and task editor. |
| Demo | [lib/demo.ts](lib/demo.ts) uses the device clock to generate sample tasks and deadline changes. [DemoGuide](components/DemoGuide.tsx) opens the relevant tasks and views from the tour. |
| Time and reminders | [lib/time.ts](lib/time.ts) uses Luxon for local dates, time zones, countdowns, and reminders. [lib/fields.ts](lib/fields.ts) validates times and links. |
| Imports and duplicates | [lib/imports.ts](lib/imports.ts) reads calendars with ical.js, parses English announcements with chrono-node and custom rules, and preserves sources and original times. |
| Storage and concurrent edits | [lib/types.ts](lib/types.ts) defines the data model. [lib/storage.ts](lib/storage.ts) uses IndexedDB transactions to prevent a stale tab from overwriting newer edits. [server/store.ts](server/store.ts) manages encrypted account data and revision checks in SQLite. |
| Academic tools | [Syllabus review](lib/syllabus-review.ts), [grade calculations](lib/grades.ts) and [study plans](lib/study.ts) work independently of an AI provider. |
| Desktop extension | [Chrome extension and setup](extension/README.md), [scoped pairing and triggers](server/extension.ts). |
| Private services | [API](server/main.ts), [synchronization](server/sync.ts), [Canvas](server/canvas.ts), [AI](server/ai.ts), [worker](server/worker.ts) and [notifications](server/notifications.ts). |
| Interface and offline access | The app uses Next.js, React, TypeScript, Tailwind CSS, and CSS Modules. The [manifest](app/manifest.ts) and [service worker](public/sw.js) support installation and offline access. |

### Run the tests

```sh
npm run lint
npm run typecheck
npm test
npm run build
npx playwright install --with-deps chromium
npm run test:e2e
```

The [unit and end-to-end tests](tests) cover time zones, daylight saving time, rescheduling, duplicate detection, merging across platforms, completion status, offline reloads, and conflicting writes from multiple tabs. Playwright starts a production server on port 3101 and a test API on port 3113. Stop any private API on that port first. [Integration tests](docs/v3.md#verification) use fixtures and controlled responses. Real provider and school access require separate verification. If you already have a compatible Chromium installation on Linux, skip the browser download and set `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/usr/bin/chromium` when running the tests.

### Reproduce the GitHub Pages demo

```sh
npm run build:demo
npm run test:demo
python3 -m http.server 3111 --bind 127.0.0.1 --directory out
```

The static build goes into `out/CourseConary/`. The static build uses Python 3 to package the extension. The demo tests and manual preview also require Python 3. The tests start and stop their own temporary server. After running the last command, open [http://127.0.0.1:3111/CourseConary/](http://127.0.0.1:3111/CourseConary/). The spelling and capitalization of `CourseConary` must match the repository name. Run `npm run build` again before switching back to the Next.js production server.

The [Checks](https://github.com/ericxmlin/CourseConary/actions/workflows/checks.yml) workflow runs on pushes and pull requests. When application changes land on `main`, [Online demo](https://github.com/ericxmlin/CourseConary/actions/workflows/pages.yml) builds and tests the static site, deploys it to GitHub Pages, then runs [desktop and mobile browser tests](demo-tests/pages.spec.ts) against the public URL. Changes limited to Markdown or `docs/` don’t trigger a deployment. You can also select **Run workflow** to deploy manually.

### The canary in each view

The [Mascot component](components/Mascot.tsx) selects a transparent PNG for the current activity. All six poses show the same canary. Open the [local mascot gallery](http://localhost:3000/studio) in development to compare them. The gallery is unavailable in production.

| <img alt="Canary with blue headphones" src="public/mascots/focus.png" width="95"> | <img alt="Canary holding a gold pocket watch" src="public/mascots/reminder.png" width="95"> | <img alt="Canary with a mint-green backpack" src="public/mascots/campus.png" width="95"> | <img alt="Canary with glasses and a pencil" src="public/mascots/help.png" width="95"> | <img alt="Canary wearing a coral scarf" src="public/mascots/celebration.png" width="95"> | <img alt="Canary with a calendar bag" src="public/mascots/planner.png" width="95"> |
| :---: | :---: | :---: | :---: | :---: | :---: |
| Study plan | Deadlines and schedule changes | Welcome and course setup | Import and syllabus review | Finishing today’s last task | Today and Calendar |

## Limitations and roadmap

- File imports and pasted announcements capture one snapshot. Reimport an updated file to detect changes. For repeating events, files include explicitly listed dates only. Subscriptions also expand [supported recurrence rules](docs/v3.md#canvas-calendar-feeds).
- Calendar feeds can omit planner items, individual extensions and submission details. Check the official course platform before relying on a deadline. A missing event never serves as proof of submission.
- Course websites must allow public access. Pages that require school login or JavaScript may need manual entry. Direct Gradescope sync depends on an officially permitted integration.
- Academic tools depend on the grading rules you confirm. Check special policies against the syllabus and ask the instructor about unclear cases.
- Deployment priorities include verifying each institution’s approved OAuth scopes, testing push delivery on target browsers and reviewing provider terms before enabling paid AI. The public demo stays independent of those services.
