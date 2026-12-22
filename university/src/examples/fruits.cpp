#include "xitdb-api.hpp"

#include <cstdio>
#include <cstdlib>
#include <vector>

// setup
using namespace xitdb::core;
using xitdb::Store, xitdb::Vec, xitdb::View;
// end

namespace {
int stop;
std::vector<size_t> ends;
std::string output;

// Prints the database, its version boundaries and the values read so far.
void print(const Store &db) {
    for (const unsigned char byte : db.database().memoryBytes()) std::printf("%02x", byte);
    for (size_t i = 0; i < ends.size(); i++) std::printf(i ? ",%zu" : " %zu", ends[i]);
    std::printf("%s\n", output.c_str());
}

Store replay() {
    // setup
    Store db = Store::memory(); // @0 root
    // end
    // The history list is created on first use. Give the viewer an empty one to start from.
    xitdb::WriteArrayList(db.database().rootCursor());
    const auto commit = [&] { ends.push_back(db.database().memoryBytes().size()); };
    commit();
    if (stop == 0) return db;

    // block
    const View fruits = db.reset(Vec{"apple", "pear", "grape"}); // @1-5 v1
    // end
    commit();
    if (stop <= 5) return db;

    // block
    const View food = db.swap(into, Vec{"eggs", "rice"}); // @6-10 v2
    // end
    commit();
    if (stop <= 10) return db;

    // block
    const View original = db.deref_at(0); // @11 v1
    if (stop == 11) return db;
    const auto before = count(original); // @12
    output += " before=" + std::to_string(before); // hide
    if (stop == 12) return db;
    const View current = db.deref(); // @13 v2
    if (stop == 13) return db;
    const auto after = count(current); // @14
    output += " after=" + std::to_string(after); // hide
    // end
    return db;
}
} // namespace

int main() {
    for (const int step : {0, 5, 10, 11, 12, 13, 14}) {
        stop = step;
        ends.clear();
        output.clear();
        print(replay());
    }
}
