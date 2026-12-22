# xitdb University

Six interactive lessons on structural sharing, radix trees, hash maps, linked array lists, sorted maps and transactions, built with TypeScript, React, SVG and Vite.

Run these commands from this directory with Node 22.13+ or 24+.

```sh
npm ci
npm run dev
```

Open the URL Vite prints. The chapter links are `#sharing`, `#array`, `#hash`, `#linked`, `#sorted` and `#transactions`. Change a value, play the animation, or use the controls beneath the diagram to visit individual steps. Select a cube to inspect it. Select an array slot to change the corresponding four bits. Escape closes an expanded diagram.

```sh
npm test
npm run build
npm run preview
```

The build produces the normal website in `dist/` plus a standalone `dist/university.html` with local fonts, styles, and scripts embedded. Open the standalone file directly for offline use.

## What the diagrams model

The first chapter starts with two logical snapshots. Each age edit appends a snapshot with a new root and profile. The diagram shows up to three versions at once. Browse earlier versions with the history arrows, then return to the latest version to edit it. Playback replays the selected edit. Reset restores the two starting snapshots. The blocks represent values and references. A physical xitdb block can contain many slots. The example uses a history list to retain all roots for the current lesson.

The second chapter follows [readArrayListSlot in Zig](https://github.com/xit-vcs/xitdb/blob/c126134184cec0820256a0afecc609d7a9b3e288/src/lib.zig#L1935-L1983). It displays the three blocks visited in an array of 4,096 entries. The separate tree height experiment shows when the number of blocks visited changes.

The third chapter follows [readMapSlot](https://github.com/xit-vcs/xitdb/blob/c126134184cec0820256a0afecc609d7a9b3e288/src/lib.zig#L1678-L1806) with illustrative 16-bit hashes. Select pear and plum to compare paths, lime for a direct hit, or kiwi for a miss. This chapter runs on the real engine: [xitdb-ts](https://github.com/xit-vcs/xitdb-ts) builds the map in memory when the page loads. `src/lab.ts` records the slots the engine reads during a lookup and decodes the blocks it wrote, and the diagram is drawn from those. Under the hood, the Grow the map box puts your own keys into a second copy of that database. Each put is a commit. The box shows the blocks the put wrote in orange and the ones it shares with the previous version in green. Keys outside the lesson get a computed 16-bit hash, so two keys can share one, and the box refuses the second. The other chapters still use hand-written models in `src/model.ts`.

The fourth chapter models [btreeInsert](https://github.com/xit-vcs/xitdb/blob/c126134184cec0820256a0afecc609d7a9b3e288/src/lib.zig#L2163-L2221) at a full leaf. The slider picks one of 17 independent examples. Position 16 uses append. The slice and concatenation controls show the resulting sequence, without simulating the on-disk joins.

The fifth chapter follows [sortedRank](https://github.com/xit-vcs/xitdb/blob/c126134184cec0820256a0afecc609d7a9b3e288/src/lib.zig#L2827-L2846) through three B+ tree leaves. Compare 17 with 18 to see how a missing key and its successor can have the same rank. The page controls below the diagram use subtree counts to seek by rank.

The sixth chapter illustrates [commitRoot](https://github.com/xit-vcs/xitdb/blob/c126134184cec0820256a0afecc609d7a9b3e288/src/lib.zig#L855-L881) and rollback with the transfer order from the C++ ledger example. The diagram replays a single transfer from the opening balances. The separate ledger below it lets you make successive transfers, reverse direction and inspect past versions. Only successful transfers add versions.

## Code viewer

Open `#code` to start the interactive examples. Use the lesson menu to jump between examples or follow the links below the code. Your language choice carries across lessons.

| Link | Lesson | What to watch |
|---|---|---|
| `#code/01` | One list, two versions | Compare the original with an extended copy. |
| `#code/02` | Your first document | Build a map containing fruit and people in one transaction. |
| `#code/03` | Reading a document | Follow the highlighted path to Bob’s name. |
| `#code/04` | Changing one thing | Watch Alice turn 26 while Bob and the fruit list stay shared. |
| `#code/05` | Cloning and freezing | Compare two names for one writable list with a frozen copy. |
| `#code/06` | Time travel | Restore the first document while keeping the birthday. |
| `#code/07` | When a transaction fails | Reject an invalid age, inspect the rollback and retry. |

Each lesson loads its own starting history. Expand **Database setup** to see how it was built.

Click a statement to run through it, or click the block header to run the whole block and its prerequisites. **Step** advances one statement. The history arrows revisit jumps, and the slider and **Play** follow execution order.

In lesson 01, Zig, TypeScript and Java have 14 steps. A **Preview** stops a callback early and completes it in a scratch database so you can inspect the bytes. Clojure and C++ have six steps because `reset!` and `swap!`, or `reset` and `swap`, each write a complete version. Switching to one of them during a write shows the result of the whole expression. Switch straight back to return to the exact statement. The history arrows skip consecutive visits to the same expression.

TypeScript runs live in the browser. Zig, Java, Clojure and C++ replay the bytes, transaction boundaries and read results captured by running the examples in their own runtimes. All five use the same tree and value views. The viewer shows the variable names introduced so far, including aliases for earlier versions.

### Adding examples

Pass a `CodeLesson` to `CodeViewer`. See `src/examples/lesson.ts` for the shared prose, steps and language-specific programs. Each program supplies a listing and a runner that returns a snapshot for a local step, starting at zero. The listing comes from the same source that runs the example.

Use numbered comments to mark equivalent operations. For example, `// @0 root` names the history list and `// @7 v2` names the second entry. A range like `;; @6-10 v2` groups several operations into one expression. The viewer uses the last checkpoint in the range for its explanation and version selection. Nested targets such as `v1.people.1` identify the second person in version 1. The same paths drive highlighting in Tree and Value. The document examples share a source file per language, with a numbered lesson marker before each section. See `src/examples/document-lessons.ts` for their text and paths.

### Refreshing recordings

The JSON files next to the example sources are bundled with the site. Normal builds, tests and offline playback only need Node and the installed npm dependencies. After changing a recorded example, run the following from this directory.

```sh
npm run build:example
npm test
```

Name one or more of `zig`, `java`, `clj` and `cpp` to record only those, as in `npm run build:example cpp`.

Regeneration uses Zig 0.17 with [xitdb at c126134](https://github.com/xit-vcs/xitdb/tree/c126134184cec0820256a0afecc609d7a9b3e288) at `../../xitdb`, a C++17 compiler with [xitdb-cpp](https://github.com/codeboost/xitdb-cpp) at `../../xitdb-cpp`, a JDK with source-file execution and HexFormat, and the Clojure CLI. The CLI resolves Clojure 1.12.0 and xitdb-clj 0.7.2, which brings in xitdb Java 0.48.0. The fifth lesson uses the low-level C++ API, because the high-level one freezes copies for you. Java, Clojure and C++ generate fresh file metadata on each run, so their recorded bytes can change even when the values stay the same. Tests check source hashes, transaction boundaries, decoded data, variable labels and read results.

## Tree visualizer

The Tree visualizer (`#visualizer`, linked from the header) is a tool, not a chapter. It runs a xitdb-ts database in memory, decodes its bytes and draws the stored objects. Maps have braces `{ }`, lists have brackets `[ ]` and sets use `#{ }`. Each ArrayList shows its item count and top block of 16 slots together. Deeper index blocks and blocks with multiple parents stay separate. Open **Inspect** for offsets, full key hashes and the storage details of both the list header and its block. Drag to move the diagram and scroll or pinch to zoom. Fit frames the current view. The expand button fills the page with the diagram, and Esc or the same button goes back.

Wide documents open in **Branches**. Each view shows part of the selected version with its parent blocks. Use the arrows, the path menu, or Page Up and Page Down on the diagram to move between groups. Click a dashed slot to jump directly to the branch it points to. To locate a particular value, select it in Value mode and return to Tree. **Full tree** shows the entire file, including the history list and links between versions.

Selecting a box highlights it. Open **Inspect** to see how it is stored and which versions read it. The inspector follows your selection in both Tree and Value. It sits on the right, or below the diagram when space is tight. Closing it keeps your selection.

The editor highlights JSON as you type. **Format** indents the draft without committing. Click **Commit** or press ⌘ Enter or Ctrl Enter to save a version and clear the editor for the next document. A failed commit leaves the draft in place. The help button opens the controls and JSON type reference.

Every change is one transaction that appends a moment to the history list:

- Commit adds the JSON document in the box as a new version. It shares nothing with the version before.
- `assoc-in keypath value` sets a value, growing maps for keys that are missing. On a list, the index one past the end appends.
- `update-in keypath inc`, `dec` or `conj value` changes a number or appends to a list.
- `update-in keypath set` turns a list into a hash set, as `(update-in db [:fruits] set)` does in Clojure. On a set, `conj value` adds a member and `disj value` removes one.

JSON has no sets, so `set` is the only way to make one. xitdb stores a hash set as a hash map whose pairs leave the value slot empty. The tree shows each member once and omits the unused value slot. A member is found by the hash of its EDN text and kept in the pair's key slot, following the importer in `xitdb-ts/example/impexp-edn`. This tool keeps members to strings, numbers, `true`, `false` and `null`.
- `dissoc-in keypath` removes a map key. An xitdb array list cannot drop one item, so it refuses list indexes.

The Tree and Value buttons switch between the diagram and the stored value as highlighted text. Value mode prints the selected version. Choose **All versions** for the whole history list. The notation menu offers three formats.

- **Typed** names each structure, as in `Map{"a": ArrayList[1, 2]}`, where `Map` is a xitdb HashMap. A hash set is `Set{1, 2}`.
- **EDN** prints what a Clojure reader would, as in `{"a" [1 2]}` or `#{1 2}`.
- **JSON** prints a value you can copy and parse directly, as in `{"a": [1, 2]}`. Sets become arrays and keyword keys such as `:age` become strings such as `"age"`. **All versions** prints an array in history order, without comments.

Keys and set members appear in hash order. With a version picked, the text its transaction wrote is marked, which shows the copied path. Selecting a value highlights it. In Typed and EDN, selecting a version's comment picks that version. The printer is `src/value-text.ts`.

A keypath can be typed as `people 0 age`, `[:people 0 :age]` or `["people", 0, "age"]`. A change that does not fit the document is refused with a reason and writes nothing. Reset empties the database and keeps the JSON draft. Choosing an example replaces both the history and the draft, and fills in a change you can apply immediately.

An object that several versions share is drawn once, under the oldest version that points to it, with a pointer from each later one. Pick a version to see the file as that version left it. Choose it from the version menu or click its slot in the history list. The info button opens the legend and transaction details without moving the diagram. The boxes its own transaction wrote are filled, the earlier boxes it shares are outlined, and everything a later transaction wrote fades, along with the later slots of the history list. Earlier boxes it does not read stay as they are. Choosing a version from the menu also moves the view to what the transaction wrote. Clicking a slot leaves the view where it is.

Objects become hash maps, arrays become array lists, strings become bytes, numbers become ints or floats, booleans become bytes with the format tag `bl`, and null stays an empty slot. This follows the importer in xitdb-ts's `example/impexp-edn`. Keys are placed by SHA-1, as in a file written with `new Hasher('SHA-1')`. `src/sha1.ts` is a synchronous SHA-1 for the browser, and a test checks that it lays out the same file as xitdb's own hasher. A change that would need more than 4,000 boxes is refused.

`src/disk-tree.ts` holds the session, the functions and the decoding. `src/tree-layout.ts` places the boxes. `src/visualizer.tsx` is the page.

All lessons run locally in the browser without opening database files or requiring a server API. xitdb's file cores and built-in hasher need Node, so `vite.config.ts` points `fs` and `crypto` at `src/node-stubs.ts` for the browser bundle. The lessons use a memory core and supply their own hashes.
