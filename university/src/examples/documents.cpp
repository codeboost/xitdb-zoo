#include "xitdb-api.hpp"

#include <cstdio>
#include <stdexcept>
#include <utility>
#include <vector>

// setup
using namespace xitdb::core;
using xitdb::Store, xitdb::Draft, xitdb::View;
using xitdb::Map, xitdb::Vec;
// end

namespace {
int stop;
std::vector<size_t> ends;
std::string output;

template <class T>
void show(const char *name, T value) {
    output += std::string(" ") + name + "=";
    if constexpr (std::is_arithmetic_v<T>) output += std::to_string(value);
    else output += value;
}

// Prints the lesson, the database, its version boundaries and the values read so far.
void print(int lesson, const Store &db) {
    std::printf("%d ", lesson);
    for (const unsigned char byte : db.database().memoryBytes()) std::printf("%02x", byte);
    for (size_t i = 0; i < ends.size(); i++) std::printf(i ? ",%zu" : " %zu", ends[i]);
    std::printf("%s\n", output.c_str());
}
void commit(const Store &db) { ends.push_back(db.database().memoryBytes().size()); }

Store start() {
    // setup
    Store db = Store::memory(); // @0 root
    // end
    // The history list is created on first use. Give the viewer an empty one to start from.
    xitdb::WriteArrayList(db.database().rootCursor());
    commit(db);
    return db;
}

// lesson 2
void writeDocument(Store &db) {
    // block
    db.transact([](Draft doc) {
        assoc(doc, "fruits", Vec{"apple", "pear", "grape"}); // @1-5
        if (stop <= 5) return;
        assoc(doc, "people", Vec{
            Map{{"name", "Alice"}, {"age", 25}},
            Map{{"name", "Bob"}, {"age", 42}},
        }); // @6-12
    }); // @13
    // end
    commit(db);
}
void readBack(Store &db) {
    // block
    const View saved = db.deref(); // @14 v1
    if (stop == 14) return;
    const auto total = count(saved["people"]); // @15
    // end
    show("count", total);
}

// lesson 3
void readDocument(Store &db) {
    // block
    const View doc = db.deref(); // @1 v1
    if (stop == 1) return;
    const View fruits = doc["fruits"]; // @2 v1.fruits
    if (stop == 2) return;
    const auto fruit = fruits[0].as<std::string>(); // @3
    // end
    show("first", fruit);
    if (stop == 3) return;

    // block
    const View people = doc["people"]; // @4 v1.people
    if (stop == 4) return;
    const View bob = people[1]; // @5 v1.people.1
    if (stop == 5) return;
    const auto name = get_in(doc, {"people", 1, "name"}).as<std::string>(); // @6
    // end
    show("name", name);
}

// lesson 4
void birthday(Store &db) {
    // block
    db.transact([](Draft doc) {
        update_in(doc, {"people", 0, "age"}, inc); // @1-4
    }); // @5
    // end
    commit(db);
}
void compareAges(Store &db) {
    // block
    const auto before = get_in(db.deref_at(0), {"people", 0, "age"}).as<int>(); // @6
    show("before", before); // hide
    if (stop == 6) return;
    const auto after = get_in(db.deref(), {"people", 0, "age"}).as<int>(); // @7
    // end
    show("after", after);
}

// lesson 5
// setup
using xitdb::WriteArrayList, xitdb::WriteCursor, xitdb::WriteHashMap;

// The low-level API stores a key's text and its hash separately.
WriteCursor field(const WriteHashMap &map, const char *key) {
    map.putKey(xitdb::sha1(key), key);
    return map.putCursor(xitdb::sha1(key));
}
// end
void compareCopies(Store &db) {
    // setup
    db.reset(Map{});
    const WriteArrayList history(db.database().rootCursor());
    // end
    commit(db);
    if (stop == 0) return;

    // block
    history.appendContext(std::nullopt, [](WriteCursor &cursor) {
        const WriteHashMap doc(cursor); // @1 v2
        if (stop == 1) return;
        const WriteArrayList big(field(doc, "big")); // @2 v2.big
        if (stop == 2) return;
        big.append("Paris"); // @3
        if (stop == 3) return;
        big.append("London"); // @4
        if (stop == 4) return;
        WriteCursor copy = field(doc, "cities"); // @5
        if (stop == 5) return;
        copy.write(big.slot()); // @6
        if (stop == 6) return;
        const WriteArrayList cities(copy); // @7 v2.cities
        if (stop == 7) return;
        cities.append("Rome"); // @8
        if (stop == 8) return;
        cities.append("Oslo"); // @9
    }); // @10
    // end
    commit(db);
    if (stop <= 10) return;

    // block
    const auto original = count(db.deref()["big"]); // @11
    show("big", original); // hide
    if (stop == 11) return;
    const auto shared = count(db.deref()["cities"]); // @12
    // end
    show("cities", shared);
    if (stop == 12) return;
    output.clear();

    // block
    history.appendContext(std::nullopt, [](WriteCursor &cursor) {
        const WriteHashMap doc(cursor); // @13 v3
        if (stop == 13) return;
        const WriteArrayList big(field(doc, "big")); // @14 v3.big
        if (stop == 14) return;
        big.append("Paris"); // @15
        if (stop == 15) return;
        big.append("London"); // @16
        if (stop == 16) return;
        WriteCursor copy = field(doc, "cities"); // @17
        if (stop == 17) return;
        copy.write(big.slot()); // @18
        if (stop == 18) return;
        copy.freeze(); // @19
        if (stop == 19) return;
        const WriteArrayList cities(copy); // @20 v3.cities
        if (stop == 20) return;
        cities.append("Rome"); // @21
        if (stop == 21) return;
        cities.append("Oslo"); // @22
    }); // @23
    // end
    commit(db);
    if (stop <= 23) return;

    // block
    const auto frozen = count(db.deref()["big"]); // @24
    show("big", frozen); // hide
    if (stop == 24) return;
    const auto separate = count(db.deref()["cities"]); // @25
    // end
    show("cities", separate);
}

// lesson 6
void restore(Store &db) {
    // block
    const View saved = db.deref_at(0); // @1 v1
    if (stop == 1) return;
    const auto latest = get_in(db.deref(), {"people", 0, "age"}).as<int>(); // @2
    // end
    show("latest", latest);
    if (stop == 2) return;

    // block
    db.reset(saved); // @3
    commit(db); // hide
    if (stop == 3) return;
    const auto restored = get_in(db.deref(), {"people", 0, "age"}).as<int>(); // @4
    // end
    show("restored", restored);
    if (stop == 4) return;

    // block
    const auto birthday = get_in(db.deref_at(1), {"people", 0, "age"}).as<int>(); // @5
    show("birthday", birthday); // hide
    if (stop == 5) return;
    const auto versions = db.count(); // @6
    // end
    show("versions", versions);
}

// lesson 7
void rejectAndRetry(Store &db) {
    // block
    try {
        db.transact([](Draft doc) {
            assoc_in(doc, {"people", 0, "age"}, -1); // @1
            if (stop == 1) return;
            throw std::invalid_argument("Invalid age"); // @2
        });
    } catch (const std::invalid_argument &) {
        show("status", "rejected"); // hide
    }
    // end
    if (stop == 1) commit(db);
    if (stop <= 2) return;

    // block
    const auto age = get_in(db.deref(), {"people", 0, "age"}).as<int>(); // @3
    show("age", age); // hide
    if (stop == 3) return;
    const auto versions = db.count(); // @4
    // end
    show("versions", versions);
    if (stop == 4) return;

    // block
    db.transact([](Draft doc) {
        assoc_in(doc, {"people", 0, "age"}, 26);
    }); // @5
    commit(db); // hide
    output.clear(); // hide
    show("versions", db.count()); // hide
    if (stop == 5) return;
    const auto corrected = get_in(db.deref(), {"people", 0, "age"}).as<int>(); // @6
    // end
    show("age", corrected);
}

void replay(int lesson) {
    Store db = start();
    if (lesson == 5) {
        compareCopies(db);
    } else if (lesson == 2) {
        if (stop > 0) writeDocument(db);
        if (stop >= 14) readBack(db);
    } else {
        const int step = std::exchange(stop, 13);
        writeDocument(db);
        stop = step;
        if (lesson == 6) birthday(db);
        if (lesson == 4 && stop > 0) birthday(db);
        if (lesson == 3 && stop > 0) readDocument(db);
        if (lesson == 4 && stop > 5) compareAges(db);
        if (lesson == 6 && stop > 0) restore(db);
        if (lesson == 7 && stop > 0) rejectAndRetry(db);
    }
    print(lesson, db);
}
} // namespace

int main() {
    // A listing stops after each marked line. Some lines cover several steps.
    const std::vector<std::pair<int, std::vector<int>>> lessons = {
        {2, {0, 5, 12, 13, 14, 15}},
        {3, {0, 1, 2, 3, 4, 5, 6}},
        {4, {0, 4, 5, 6, 7}},
        {5, {0,  1,  2,  3,  4,  5,  6,  7,  8,  9,  10, 11, 12,
             13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25}},
        {6, {0, 1, 2, 3, 4, 5, 6}},
        {7, {0, 1, 2, 3, 4, 5, 6}},
    };
    for (const auto &[lesson, steps] : lessons)
        for (const int step : steps) {
            stop = step;
            ends.clear();
            output.clear();
            replay(lesson);
        }
}
