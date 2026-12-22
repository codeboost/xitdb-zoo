# xitdb zoo

The website for [xitdb](https://github.com/xit-vcs/xitdb), an immutable embedded database, and its versions for Zig, TypeScript, Java, Clojure and C++.

| Path           | What it is                                                                 | Source        |
| -------------- | -------------------------------------------------------------------------- | ------------- |
| `/`            | The landing page. Its animals live in a real xitdb database in the browser | `home/`       |
| `/university/` | Interactive lessons, the code viewer and the tree visualizer               | `university/` |
| `/agents/`     | The same information as markdown for AI agents                             | `home/`       |
| `/agents.md`   | The markdown on its own. `/llms.txt` is a copy                             | generated     |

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

`npm test` covers both the landing page and University. `npm run build` type-checks and writes the whole site to `dist/`. The site expects to be served from the root of a domain. University also still runs and builds on its own from `university/`.

## The landing page

- `animals.ts` holds the voxel animals and `scene.ts` draws them. Neither knows about xitdb.
- `live-file.ts` is the page’s database. Each edit is a transaction, and `file-map.tsx` draws the resulting file byte for byte with University’s decoder.
- `power-cut.ts` records every write of one transaction, so that the page can stop after any of them and open what is left. A test opens the file after each one.
- `readme.tsx` embeds University’s code viewer with its lessons.
- `open/` has one program per language that reads the `zoo.db` file you can download from the page. The page shows the part between the `show` and `end` comments.
- `content.ts` has the facts about each language. The landing page and `agents-markdown.ts` both use it, and the markdown takes its code from the University examples and `open/`, so change things there and not in the output.

The programs in `open/` are not part of `npm test`, because they need all five toolchains. After changing one, or the shape of the database in `live-file.ts`, download a file from the page and run them against it. All five should print the same lines.
