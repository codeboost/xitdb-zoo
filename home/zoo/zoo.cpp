#include "xitdb-api.hpp"
#include <iostream>

using namespace xitdb::core;
using xitdb::Draft, xitdb::Map, xitdb::SortedMap, xitdb::Vec;

int main() {
    auto db = xitdb::Store::memory();
    db.reset(Map{
        {"animals", Map{
            {"gecko", Map{{"name", "Gus"}, {"eats", Vec{"crickets", "mango"}}}},
            {"macaw", Map{{"name", "Rio"}, {"eats", Vec{"walnuts"}}}},
        }},
        {"names", SortedMap{{"Gus", "gecko"}, {"Rio", "macaw"}}},
    });

    // show read
    const auto eats = get_in(db.deref(), {"animals", "gecko", "eats"});
    // end
    for (const xitdb::View food : eats) std::cout << food.as<std::string>() << "\n";

    // show change
    db.transact([](Draft zoo) {
        assoc_in(zoo, {"animals", "rhino"}, Map{{"name", "Otis"}});
        // the index: names in order, each with the animal it belongs to
        assoc_in(zoo, {"names", "Otis"}, "rhino");
    });
    // end

    for (const auto &[name, kind] : entries(db.deref()["names"]))
        std::cout << name << " " << kind.as<std::string>() << "\n";
}
