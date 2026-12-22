// Runs matrix scripts with the high-level C++ API. See driver.ts, which this follows.
#include "xitdb-api.hpp"
#include <cstring>
#include <iostream>
#include <sstream>

using namespace xitdb::core;
using xitdb::Draft, xitdb::Key, xitdb::Kind, xitdb::Path, xitdb::Store, xitdb::Value, xitdb::View;

// Something this API has no way to do, as opposed to something that goes wrong.
struct Cannot : std::runtime_error {
    using runtime_error::runtime_error;
};

std::string from_hex(std::string_view hex) {
    std::string bytes;
    for (size_t i = 0; i + 1 < hex.size(); i += 2)
        bytes += static_cast<char>(std::stoi(std::string(hex.substr(i, 2)), nullptr, 16));
    return bytes;
}
std::string to_hex(std::string_view bytes) {
    static const char digits[] = "0123456789abcdef";
    std::string hex;
    for (unsigned char byte : bytes) {
        hex += digits[byte >> 4];
        hex += digits[byte & 15];
    }
    return hex;
}

// A parsed value: a scalar's text, or a collection's kind with its items and keys.
struct Node {
    std::string text, kind;
    std::vector<Node> items;
    std::vector<std::string> keys;
    bool is_set() const { return kind.find('#') != std::string::npos; }
    bool is_map() const { return !kind.empty() && kind.back() == '{' && !is_set(); }
};
Node parse(std::string_view source, size_t &at) {
    Node node;
    const size_t start = at;
    at = std::min(source.find_first_of("[{,]}=", at), source.size());
    if (at == source.size() || (source[at] != '[' && source[at] != '{')) {
        node.text = source.substr(start, at - start);
        return node;
    }
    node.kind = source.substr(start, ++at - start);
    while (source.at(at) != ']' && source[at] != '}') {
        if (source[at] == ',') at++;
        Node item = parse(source, at);
        if (node.is_map()) {
            node.keys.push_back(from_hex(item.text));
            item = parse(source, ++at);
        }
        node.items.push_back(std::move(item));
    }
    at++;
    return node;
}
Node parse(std::string_view source) {
    size_t at = 0;
    return parse(source, at);
}

bool is_bool(const std::string &text) { return text.rfind("t626c:", 0) == 0; }
bool has_tags(const Node &node) {
    if (!node.text.empty() && node.text[0] == 't' && !is_bool(node.text)) return true;
    for (const Node &item : node.items)
        if (has_tags(item)) return true;
    return false;
}

Value value(const Node &node) {
    if (node.kind.empty()) {
        const std::string body = node.text.substr(1);
        if (node.text == "nil") return xitdb::nil;
        if (is_bool(node.text)) return node.text == "t626c:2374";
        switch (node.text[0]) {
        case 'u': return uint64_t{std::stoull(body)};
        case 'i': return int64_t{std::stoll(body)};
        case 'f': {
            const uint64_t bits = std::stoull(body, nullptr, 16);
            double number;
            std::memcpy(&number, &bits, sizeof number);
            return number;
        }
        case 'b': return from_hex(body);
        case 'r': {
            std::string letters(std::stoul(body), ' ');
            for (size_t i = 0; i < letters.size(); i++) letters[i] = static_cast<char>('a' + i % 26);
            return letters;
        }
        }
        throw std::invalid_argument("Unknown value " + node.text);
    }
    if (node.kind == "{" || node.kind == "#{")
        throw Cannot("The Store API creates counted maps and sets, not plain ones.");
    auto entries = [&](auto map) -> Value {
        for (size_t i = 0; i < node.items.size(); i++) map.emplace(node.keys[i], value(node.items[i]));
        return map;
    };
    auto members = [&](auto set) -> Value {
        for (const Node &item : node.items) set.insert(from_hex(item.text.substr(1)));
        return set;
    };
    auto items = [&](auto list) -> Value {
        for (const Node &item : node.items) list.push_back(value(item));
        return list;
    };
    if (node.kind == "c{") return entries(xitdb::Map{});
    if (node.kind == "o{") return entries(xitdb::SortedMap{});
    if (node.kind == "c#{") return members(xitdb::Set{});
    if (node.kind == "o#{") return members(xitdb::SortedSet{});
    if (node.kind == "[") return items(xitdb::Vec{});
    if (node.kind == "l[") return items(xitdb::List{});
    throw std::invalid_argument("Unknown kind " + node.kind);
}

// The Store API has no type for tagged bytes and hands out a low-level cursor for them.
void write_tagged(xitdb::WriteCursor cursor, const Node &node) {
    if (node.kind.empty()) {
        const std::string tag = from_hex(node.text.substr(1, 4)), bytes = from_hex(node.text.substr(6));
        cursor.write(xitdb::Bytes{bytes, xitdb::FormatTag{tag[0], tag[1]}});
        return;
    }
    if (node.kind != "o{") throw std::invalid_argument("Tagged bytes in " + node.kind);
    const xitdb::WriteSortedMap map(cursor);
    for (size_t i = 0; i < node.items.size(); i++) write_tagged(map.putCursor(node.keys[i]), node.items[i]);
}

Path path(const std::string &text) {
    std::vector<Key> keys;
    std::istringstream parts(text);
    for (std::string part; std::getline(parts, part, '/');) {
        if (part.empty()) continue;
        if (part[0] == 'k') keys.emplace_back(from_hex(part.substr(1)));
        else keys.emplace_back(int64_t{std::stoll(part)});
    }
    return Path(std::move(keys));
}
std::vector<std::string> split(const std::string &line) {
    std::istringstream words(line);
    return {std::istream_iterator<std::string>(words), {}};
}

void change(const Draft &root, const std::vector<std::string> &args) {
    const std::string &op = args[0];
    const Path at = path(args[1]);
    if (op == "remove") {
        const Key last = *(at.end() - 1);
        const Draft parent = get_in(root, Path(std::vector<Key>(at.begin(), at.end() - 1)));
        if (last.is_name()) dissoc(parent, last);
        else remove_at(parent, last);
        return;
    }
    const Draft place = get_in(root, at);
    if (op == "put") {
        const Node node = parse(args[2]);
        if (has_tags(node)) write_tagged(place.write_cursor(), node);
        else assoc_in(root, at, value(node));
    } else if (op == "add") conj(place, value(parse(args[2])));
    else if (op == "drop") disj(place, from_hex(args[2].substr(1)));
    else if (op == "insert") insert_at(place, int64_t{std::stoll(args[2])}, value(parse(args[3])));
    else if (op == "keep") slice(place, std::stoull(args[2]), std::stoull(args[3]));
    else if (op == "join") concat(place, get_in(root, path(args[2])));
    else if (op == "copy") assoc_in(root, path(args[2]), place);
    else throw std::invalid_argument("Unknown operation " + op);
}

std::string message(const std::exception &error) {
    std::string text = error.what();
    for (char &c : text)
        if (!std::isalnum(static_cast<unsigned char>(c)) && !std::strchr(" .:'-_", c)) c = ' ';
    return text;
}
const std::string listed = "!found only by listing";
std::string join(const std::vector<std::string> &parts, char separator) {
    std::string all;
    for (const std::string &part : parts) all += (&part == &parts[0] ? "" : std::string(1, separator)) + part;
    return all;
}

std::string read_value(const View &view) try {
    std::vector<std::string> parts;
    std::string kind;
    switch (view.kind()) {
    case Kind::Nil: return "nil";
    case Kind::Bool: return "t626c:" + to_hex(view.as<bool>() ? "#t" : "#f");
    case Kind::Int: return "i" + std::to_string(view.as<int64_t>());
    case Kind::Uint: return "u" + std::to_string(view.as<uint64_t>());
    case Kind::Float: {
        const double number = view.as<double>();
        uint64_t bits;
        std::memcpy(&bits, &number, sizeof bits);
        std::string bytes;
        for (int shift = 56; shift >= 0; shift -= 8) bytes += static_cast<char>(bits >> shift);
        return "f" + to_hex(bytes);
    }
    case Kind::String: {
        const xitdb::BytesObject object = view.cursor()->readBytesObject();
        if (object.formatTag)
            return "t" + to_hex({object.formatTag->data(), 2}) + ":" + to_hex(object.value);
        const std::string text = view.as<std::string>();
        if (text.size() <= 64) return "b" + to_hex(text);
        const xitdb::Hash hash = xitdb::sha1(text);
        return "h" + std::to_string(text.size()) + ":" +
               to_hex({reinterpret_cast<const char *>(hash.bytes.data()), hash.bytes.size()});
    }
    case Kind::Vec:
    case Kind::List:
        kind = view.kind() == Kind::Vec ? "[" : "l[";
        for (const View item : seq(view)) parts.push_back(read_value(item));
        // Listing and looking up take different routes through the tree.
        for (size_t i = 0; i < parts.size(); i += 7)
            if (read_value(nth(view, static_cast<int64_t>(i))) != parts[i]) parts[i] = listed;
        break;
    case Kind::Map:
    case Kind::SortedMap:
        kind = view.kind() == Kind::Map ? "m{" : "o{";
        for (const auto &[key, val] : entries(view)) {
            const std::string name = key;
            parts.push_back(to_hex(name) + "=" + (contains(view, name) ? read_value(get(view, name)) : listed));
        }
        break;
    case Kind::Set:
    case Kind::SortedSet:
        kind = view.kind() == Kind::Set ? "m#{" : "o#{";
        for (const View member : seq(view))
            parts.push_back(contains(view, member.as<std::string>()) ? read_value(member) : listed);
        break;
    }
    if (count(view) != parts.size()) return "!count says " + std::to_string(count(view));
    return kind + join(parts, ',') + (kind.back() == '[' ? "]" : "}");
} catch (const std::exception &error) {
    return "!" + message(error);
}

std::string run(const std::vector<std::string> &lines) {
    std::string output;
    Store db = Store::open(split(lines[1])[1]);
    for (size_t i = 2; i < lines.size(); i++) {
        const std::vector<std::string> args = split(lines[i]);
        if (args[0] == "dump") {
            std::vector<std::string> versions;
            for (const View version : db.history()) versions.push_back(read_value(version));
            output = join(versions, '|');
        } else if (args[0] == "compact") db.compact(args[1]);
        else if (args[0] == "undo") db.reset(db.deref_at(std::stoll(args[1])));
        else {
            std::vector<std::vector<std::string>> changes;
            while (lines[++i] != "commit") changes.push_back(split(lines[i]));
            const auto &first = changes[0];
            // Replacing the whole document has its own function.
            if (first[0] == "put" && first[1] == "/" && !has_tags(parse(first[2]))) {
                if (changes.size() > 1) throw std::invalid_argument("Changes after a new document");
                db.reset(value(parse(first[2])));
            } else
                db.transact([&](Draft root) {
                    for (const auto &each : changes) change(root, each);
                });
        }
    }
    return output;
}

int main() {
    std::vector<std::string> job;
    for (std::string line; std::getline(std::cin, line);) {
        if (line != "end") {
            job.push_back(line);
            continue;
        }
        std::string result;
        try {
            result = "ok\t" + run(job);
        } catch (const Cannot &error) {
            result = std::string("cannot\t") + error.what();
        } catch (const std::exception &error) {
            result = "error\t" + message(error);
        }
        std::cout << split(job[0])[1] << "\t" << result << std::endl;
        job.clear();
    }
}
