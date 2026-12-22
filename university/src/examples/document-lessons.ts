import type { CodeLesson } from '../code-program.ts'

// Some languages do a step differently enough to need their own words for a section.
type Prose = Partial<Record<string, (string | undefined)[]>>
type Lesson = Omit<CodeLesson, 'programs'> & { prose?: Prose }
const section = (title: string, prose: string) => ({ title, prose })
const step = (message: string, path?: string, version?: number) => ({ message, path, version })
const preview = (message: string, path?: string) => ({ message, path, preview: true })
const seed = 'Save the document'
const birthday = 'Alice turns 26'

function cities(version: string, frozen: boolean) {
  const big = version + '.big'
  const copy = version + '.cities'
  return [
    preview('Open a fresh map for this experiment.', version),
    preview('Create the original list.', big),
    preview('Paris goes in the first slot.', big + '.0'),
    preview('London completes the two-city list.', big + '.1'),
    preview('Reserve a second key called cities.', copy),
    preview('Both keys now point to the same list.', copy),
    ...(frozen
      ? [preview('Freeze before opening the writable list. The next write will copy it.', copy)]
      : []),
    preview('Open the list through the cities key.', copy),
    preview(
      frozen ? 'Only cities gains Rome. The paths have split.' : 'Rome appears through both keys.',
      copy + '.2',
    ),
    preview(
      frozen
        ? 'Oslo brings cities to four. The original still has two.'
        : 'Oslo is visible through both keys, too.',
      copy + '.3',
    ),
    step(
      frozen
        ? 'The lists now have separate storage. Compare their counts.'
        : 'Both keys share one list. How many cities will each count return?',
    ),
    step(
      frozen
        ? 'The original kept its two cities.'
        : 'The original grew too. Both names pointed to the same writable list.',
      big,
    ),
    step(
      frozen
        ? 'Two cities in the original, four in the copy.'
        : 'Both counts are four. Try freezing the list below.',
      copy,
    ),
  ]
}

export const documents: Lesson[] = [
  {
    title: 'Your first document',
    intro:
      'A single history entry can hold a whole document. Let’s put two lists inside a map and save them together.',
    versions: [seed],
    sections: [
      section(
        'Build the document',
        'Start with three fruits. Then add Alice and Bob as maps in the people list. Step through the writes or run the whole transaction.',
      ),
      section(
        'Check the result',
        'Open the latest entry and count the people. Switch to Value to see exactly what was saved.',
      ),
    ],
    steps: [
      step('The history is empty. Run the first block to save a document.'),
      preview('The first history entry holds a map.', 'v1'),
      preview('The fruits key points to an empty list.', 'v1.fruits'),
      preview('Apple fits inside the first slot.', 'v1.fruits.0'),
      preview('Pear takes the second slot.', 'v1.fruits.1'),
      preview('The fruit list is complete.', 'v1.fruits.2'),
      preview('The people list sits beside fruits.', 'v1.people'),
      preview('Alice gets a map in slot 0.', 'v1.people.0'),
      preview('The name is stored in the pair itself.', 'v1.people.0.name'),
      preview('Alice is 25.', 'v1.people.0.age'),
      preview('Bob gets his own map in slot 1.', 'v1.people.1'),
      preview('Bob’s name and Alice’s name live in different maps.', 'v1.people.1.name'),
      preview('Bob is 42. Both lists are ready to commit.', 'v1.people.1.age'),
      step('One transaction saved both lists in version 1.'),
      step('The latest history entry is the document we just wrote.', 'v1'),
      step('The people list stores its count in the header.', 'v1.people'),
    ],
  },
  {
    title: 'Reading a document',
    intro:
      'Start with the document from the previous lesson. Follow the highlighted path to see how a read reaches one value inside it.',
    versions: [seed],
    sections: [
      section(
        'Find the first fruit',
        'Open the latest map, follow the fruits key and read index 0. The rest of the document stays untouched.',
      ),
      section(
        'Find Bob’s name',
        'Follow people to index 1. This time the item is another map, so there’s one more key to look up.',
      ),
    ],
    prose: {
      Clojure: [
        'Dereferencing db gives you a map backed by the database. Read the first fruit without materializing the whole document.',
        'Read Bob’s map with nth. Then use get-in to follow the entire path to his name in one expression.',
      ],
      'C++': [
        'deref gives you a View of the latest document. It works like a cursor, so nothing is loaded until you ask for a value with as.',
        'Read Bob’s map by index. Then use get_in to follow the entire path to his name in one call.',
      ],
    },
    steps: [
      step('One saved document, two paths to explore.'),
      step('Open the document at the latest history slot.', 'v1'),
      step('Follow the fruits key to its list.', 'v1.fruits'),
      step('Read slot 0. The fruit is stored right there.', 'v1.fruits.0'),
      step('Back at the document, take the people branch.', 'v1.people'),
      step('Index 1 leads to Bob’s map.', 'v1.people.1'),
      step(
        'The name fits inside the key-value pair. The history still has one version.',
        'v1.people.1.name',
      ),
    ],
  },
  {
    title: 'Changing one thing',
    intro: 'Alice turns 26. Which parts of the document need to be written again?',
    versions: [seed, birthday],
    sections: [
      section(
        'Update Alice’s age',
        'Start from the latest version. Follow people to index 0 and change one field. Watch the new path appear beside the old one.',
      ),
      section(
        'Check both versions',
        'Read Alice’s age from the first and last entries. The original is still available, and both versions share Bob and the fruit list.',
      ),
    ],
    steps: [
      step('Alice is 25 in version 1.', 'v1.people.0.age'),
      preview('Open the next version from the existing map.', 'v2'),
      preview('Open a writable people list.', 'v2.people'),
      preview('Only Alice’s map needs a writable copy.', 'v2.people.0'),
      preview('Change the age on the new path.', 'v2.people.0.age'),
      step('The shaded boxes are new. Follow the shared links to Bob and fruits.'),
      step('The first version still says 25.', 'v1.people.0.age', 1),
      step('The second version says 26.', 'v2.people.0.age', 2),
    ],
  },
  {
    title: 'Cloning and freezing',
    intro:
      'Two keys can point to the same list. Inside a transaction that list can still change. Try the same edit twice to see why freezing matters.',
    versions: ['Empty map', 'Share a list', 'Freeze before editing'],
    prose: {
      'C++': [
        'The high-level C++ API freezes copies for you, so this lesson uses the low-level one. Point cities at the big list, then add Rome and Oslo through cities.',
      ],
    },
    sections: [
      section(
        'Give one list two names',
        'Start with Paris and London under big. Point cities at that list, then add Rome and Oslo through cities.',
      ),
      section(
        'Count both lists',
        'Predict the two counts before you run this block. Did big change?',
      ),
      section(
        'Freeze before editing',
        'Repeat the experiment with a fresh pair of cities. Freeze the shared list before adding Rome and Oslo.',
      ),
      section(
        'Compare the counts',
        'Follow each key to its list. This time the extra cities appear only in the copy.',
      ),
    ],
    steps: [
      step('Start with an empty map. Both experiments will stay in history.'),
      ...cities('v2', false),
      ...cities('v3', true),
    ],
  },
  {
    title: 'Time travel',
    intro:
      'Version 1 has Alice at 25. Version 2 has her at 26. Bring back the first document while keeping the birthday in history.',
    versions: [seed, birthday, 'Restore the first document'],
    sections: [
      section(
        'Choose a moment',
        'Save a reference to entry 0. Check the latest age before restoring anything.',
      ),
      section(
        'Make it current again',
        'Append the saved reference. Look for two history slots pointing to the same document.',
      ),
      section(
        'Revisit the birthday',
        'Read entry 1 and count the versions. Restoring an old value is itself a new transaction.',
      ),
    ],
    steps: [
      step('The birthday is the latest transaction.'),
      step('Keep a reference to the first document.', 'v1', 1),
      step('Alice is currently 26.', 'v2.people.0.age', 2),
      step('Version 3 points back to the same document as version 1.'),
      step('The latest document has Alice at 25 again.', 'v3.people.0.age', 3),
      step('Version 2 still records the birthday.', 'v2.people.0.age', 2),
      step('All three history entries remain readable.', 'root', 3),
    ],
  },
  {
    title: 'When a transaction fails',
    intro:
      'Start again with Alice at 25. Try saving an invalid age, inspect the database after the error, then retry.',
    versions: [seed, 'Correct the age'],
    sections: [
      section(
        'Reject an invalid edit',
        'Write a negative age and raise an error inside the transaction. Watch what happens to the pending changes.',
      ),
      section(
        'Check for partial writes',
        'Read Alice’s age and count the history entries. A failed transaction should change neither.',
      ),
      section(
        'Try again',
        'Commit a valid age and read it back. The next successful write takes the second history slot.',
      ),
    ],
    steps: [
      step('There is one committed document.'),
      preview('The negative age is visible only in this scratch preview.', 'v2.people.0.age'),
      step('The error rolled back the attempted write. Only version 1 remains.'),
      step('Alice’s age is unchanged.', 'v1.people.0.age'),
      step('The failed edit added no history entry.', 'root'),
      step('The retry succeeded. Version 2 is now committed.'),
      step('The latest age is 26. The original document is still available.', 'v2.people.0.age'),
    ],
  },
]
