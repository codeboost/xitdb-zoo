#include "xitdb-api.hpp"
#include <iostream>

using namespace xitdb::core;

int main() {
    // show
    xitdb::FileOptions options;
    options.readOnly = true;
    auto db = xitdb::Store::open("zoo.db", options);

    // every entry in the history is a version you made
    for (const xitdb::View moment : db.history()) {
        std::cout << moment["change"].as<std::string>() << " "
                  << count(moment["blocks"]) << "\n";
    }
    // end
}
