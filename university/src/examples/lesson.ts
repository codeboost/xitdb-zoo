import { listing, type CodeLesson, type Program } from '../code-program.ts'
import { runTypeScript } from './fruits.ts'
import typescript from './fruits.ts?raw'
import clojure from './fruits.clj?raw'
import clojureRecording from './fruits.clj.json'
import cpp from './fruits.cpp?raw'
import cppRecording from './fruits.cpp.json'
import java from './fruits.java?raw'
import javaRecording from './fruits.java.json'
import zig from './fruits.zig?raw'
import zigRecording from './fruits.zig.json'
import { recordedRunner } from './recorded-runner.ts'
import { documents } from './document-lessons.ts'
import { documentListing } from './document-listing.ts'
import { runDocument } from './documents.ts'
import tsSource from './documents.ts?raw'
import zigSource from './documents.zig?raw'
import javaSource from './documents.java?raw'
import cljSource from './documents.clj?raw'
import cppSource from './documents.cpp?raw'
import zigDocs from './documents.zig.json'
import javaDocs from './documents.java.json'
import cljDocs from './documents.clj.json'
import cppDocs from './documents.cpp.json'

export const fruitsLesson: CodeLesson = {
  title: 'One list, two versions',
  intro:
    'Start with an empty history in memory. Run a block or click a line to see the database at that point.',
  programs: [
    {
      language: 'Zig',
      engine: 'Zig · Recorded',
      ...listing(zig),
      run: recordedRunner(zigRecording),
    },
    {
      language: 'TypeScript',
      engine: 'TypeScript · Live',
      ...listing(typescript),
      run: runTypeScript,
    },
    {
      language: 'Java',
      engine: 'Java · Recorded',
      ...listing(java),
      run: recordedRunner(javaRecording),
    },
    {
      language: 'Clojure',
      engine: 'Clojure · Recorded',
      ...listing(clojure),
      run: recordedRunner(clojureRecording),
      prose: [
        'The database works like an atom. Use reset! to store a vector of three fruits in one transaction. The first entry in the history now holds that vector.',
        'Use swap! to apply conj to the latest vector. Adding eggs and rice creates a second version. What happens to the first one?',
        'Read the first version with deref-at and the latest with @db. Count the items in each. Did the first vector change?',
      ],
    },
    {
      language: 'C++',
      engine: 'C++ · Recorded',
      ...listing(cpp),
      run: recordedRunner(cppRecording),
      prose: [
        'A Store holds one value and remembers every value it has held. Use reset to store a vector of three fruits in one transaction.',
        'swap applies a function to the latest value. Here into adds eggs and rice, which creates a second version. What happens to the first one?',
        'Read the first version with deref_at and the latest with deref. Count the items in each. Did the first vector change?',
      ],
    },
  ],
  sections: [
    {
      title: 'Write a list of fruit',
      prose:
        'The history list holds one entry per transaction. Put three fruits in its first entry. While you step through the callback, the diagram previews the unfinished list.',
    },
    {
      title: 'Extend a copy',
      prose:
        'Index −1 gives us the latest slot. Start a second transaction from that slot and add two foods. Watch what happens to the original list.',
    },
    {
      title: 'Read both versions',
      prose:
        'Open the first entry at index 0 and the latest at −1. Count the items in each. Did the first list change?',
    },
  ],
  versions: ['Write the fruit list', 'Extend a copy'],
  steps: [
    {
      message: 'The history list is empty. Step into the first transaction or run the whole block.',
    },
    { message: 'Open a new list inside the first history slot.', preview: true },
    { message: 'Apple fits inside slot 0. It needs no separate byte array.', preview: true },
    { message: 'Pear occupies slot 1. The list now has two items.', preview: true },
    { message: 'Grape fills slot 2. All three writes belong to one transaction.', preview: true },
    { message: 'Version 1 is committed. It contains three fruits.' },
    { message: 'Read the most recent slot. It points to the original three-item list.' },
    { message: 'Open a writable copy of the list in the next history slot.', preview: true },
    { message: 'Append eggs to the copy. Version 1 still has three items.', preview: true },
    { message: 'Rice brings the copy to five items. The original stays untouched.', preview: true },
    { message: 'Version 2 is committed. Both lists are available through history.' },
    { message: 'Index 0 opens version 1. Later writes fade in the diagram.', version: 1 },
    { message: 'Read the item count stored in the original list header.', version: 1 },
    { message: 'Read version 2, the latest entry.', version: 2 },
    { message: 'The copy grew by two. The first list stayed at three.', version: 2 },
  ],
}

export const lessons: CodeLesson[] = [
  fruitsLesson,
  ...documents.map(({ prose, ...lesson }, i) => {
    const id = (i + 2) as 2 | 3 | 4 | 5 | 6 | 7
    const program = (language: string, source: string, run: Program['run']): Program => ({
      language,
      engine: language + (language === 'TypeScript' ? ' · Live' : ' · Recorded'),
      ...documentListing(source, id),
      prose: prose?.[language],
      run,
    })
    return {
      ...lesson,
      programs: [
        program('Zig', zigSource, recordedRunner(zigDocs[id])),
        program('TypeScript', tsSource, (step) => runDocument(id, step)),
        program('Java', javaSource, recordedRunner(javaDocs[id])),
        program('Clojure', cljSource, recordedRunner(cljDocs[id])),
        program('C++', cppSource, recordedRunner(cppDocs[id])),
      ],
    }
  }),
]
