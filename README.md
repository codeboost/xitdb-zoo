# xitdb zoo

The website for [xitdb](https://github.com/xit-vcs/xitdb), an immutable embedded database, and its versions for Zig, TypeScript, Java, Clojure and C++.

| Path                | What it is                                                                 | Source             |
| ------------------- | -------------------------------------------------------------------------- | ------------------ |
| `/`                 | The landing page. Its animals live in a real xitdb database in the browser | `home/`            |
| `/university/`      | Interactive lessons, the code viewer and the tree visualizer               | `university/`      |
| `/compatibility/`   | Which languages can open and change each other’s files                     | `home/`, `matrix/` |
| `/compatibility.db` | The report behind that page, a xitdb database                              | `matrix/report.db` |
| `/agents/`          | The same information as markdown for AI agents                             | `home/`            |
| `/agents.md`        | The markdown on its own. `/llms.txt` is a copy                             | generated          |

## Run it

```bash
npm install
npm run dev
```

```bash
npm test
npm run build
npm run preview
```

`npm test` covers the landing page, the matrix and University. `npm run build` type-checks and writes the whole site to `dist/`. The site expects to be served from the root of a domain, unless `SITE_BASE` names a folder for it, such as `/xitdb-zoo/`. University also still runs and builds on its own from `university/`.

## Publishing

`.github/workflows/site.yml` tests and builds the site on every push. On the main branch it also publishes to GitHub Pages at <https://codeboost.github.io/xitdb-zoo/>, and does so again after each nightly run of the matrix, with the latest report. Pages has to be on, under Settings, Pages, with “GitHub Actions” as the source. For a domain of its own, set `SITE_BASE` in the workflow to `/`.

## The landing page

The page explains what xitdb is first and adds one idea per section after that: the shape of the data, the structures, transactions, versions and how they share space, agents, and then the examples and the languages. `main.tsx` has the order.

- `animals.ts` holds the voxel animals and `scene.ts` draws them. Neither knows about xitdb.
- `live-file.ts` is the page’s database. Each save is a transaction, and `file-map.tsx` draws the resulting file byte for byte with University’s decoder.
- `draft.ts` holds the blocks a visitor added or removed but hasn’t saved. `value.tsx` prints everything in the database beside the animal.
- `readme.tsx` embeds University’s code viewer with its lessons.
- `playground.tsx` is the animal with its tools and timeline.
- `zoo/` has one program per language for the short examples. The page shows the parts between the `show read` or `show change` comment and `end`.
- `open/` has one program per language that reads the `zoo.db` file you can download from the page. The page shows the part between the `show` and `end` comments.
- `content.ts` has the facts about each language. The landing page and `agents-markdown.ts` both use it, and the markdown takes its code from the University examples and `open/`, so change things there and not in the output.

The programs in `open/` are not part of `npm test`, because together they need all five toolchains. After changing one, or the shape of the database in `live-file.ts`, download a file from the page and run them against it. All five should print the same lines. The programs in `zoo/` need nothing but the library, and all five should also print the same lines. `npm test` runs the TypeScript one.

## The compatibility matrix

`npm run matrix` has every language write the same files, has every language read and change all of them, and then has every language read each changed file. It adds the result to `matrix/report.db` as a new version. It takes about a minute, plus a few minutes the first time.

```bash
npm run matrix
```

```bash
npm run matrix -- --only hash-map
```

The second form runs one case and leaves the report alone.

It needs git, Node 22, a JDK (17 or later), a C++17 compiler and Zig 0.17. Set `ZIG` if `zig` isn’t on the path. It keeps everything it downloads and builds in `matrix/.cache`. Each run tests the newest commit of xitdb for Zig and C++, the newest release of xitdb for Java and of xitdb-clj, and the TypeScript version that this site uses.

The command fails if a check that passed in the run before doesn’t pass any more. The new result is in the report by then, so each break fails one run.

### On GitHub

`.github/workflows/matrix.yml` runs the matrix every night, and when something that affects it is pushed. Runs on the main branch save the report to the branch `compatibility-report`, which holds only that file. Each save replaces the branch’s single commit, because the file has its own history. The other runs compare with that report and leave it alone. Every run also has its report as an artifact.

To put the latest report into a build, fetch it first.

```bash
git fetch origin compatibility-report && git show FETCH_HEAD:report.db > matrix/report.db
```

### On a server

Pass the path of the report that the site serves. The page loads the report in the browser, so it doesn’t need a new build. The first run into a new file starts a new history, so copy `matrix/report.db` there first to keep the old one.

```bash
npm run matrix -- /var/www/xitdb/compatibility.db
```

A run in which nothing changed adds about 1 KB. If a library doesn’t build, the command fails and the report stays as it was. A build of the site puts `matrix/report.db` in `dist/`, so don’t copy that file over the one on the server. The summary in `/agents.md` also comes from `matrix/report.db` and only changes with a build.

### How it works

- `cases.ts` lists what is written and changed, and has a small model on plain JavaScript values that works out what should be in each file.
- `values.ts` is the text form of values that the runner and the drivers share. It also compares two values and says in words what differs.
- `drivers/` has one program per language. Each reads a script of operations and runs it with that language’s own API. When a library has no way to do something, the driver answers `cannot` and the page shows that as different from a failure.
- `check.ts` runs the drivers and `report.ts` writes and reads the report.

To add a case, add it to `cases.ts`. The drivers only need a change for a new kind of operation or value.
