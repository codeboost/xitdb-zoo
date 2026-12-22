// Runs matrix scripts with xitdb for Java. See driver.ts, which this follows.
import io.github.radarroark.xitdb.*;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.*;

public class Driver {
    // A parsed value: a scalar’s text, or a collection’s kind with its items and keys.
    record Node(String text, String kind, List<Node> items, List<String> keys) {}

    static class Parser {
        final String source;
        int at = 0;
        Parser(String source) { this.source = source; }
        Node value() {
            int start = at;
            while (at < source.length() && "[{,]}=".indexOf(source.charAt(at)) < 0) at++;
            if (at == source.length() || "[{".indexOf(source.charAt(at)) < 0)
                return new Node(source.substring(start, at), null, null, null);
            var kind = source.substring(start, ++at);
            var items = new ArrayList<Node>();
            var keys = new ArrayList<String>();
            while ("]}".indexOf(source.charAt(at)) < 0) {
                if (source.charAt(at) == ',') at++;
                var item = value();
                if (isMap(kind)) {
                    keys.add(item.text);
                    at++;
                    item = value();
                }
                items.add(item);
            }
            at++;
            return new Node(null, kind, items, keys);
        }
    }
    static boolean isSet(String kind) { return kind.contains("#"); }
    static boolean isMap(String kind) { return kind.endsWith("{") && !isSet(kind); }

    static final HexFormat HEX = HexFormat.of();
    static Database.Bytes bytes(String hex) { return new Database.Bytes(HEX.parseHex(hex)); }

    static void writeValue(WriteCursor cursor, Node value) throws Exception {
        if (value.kind == null) {
            var text = value.text;
            var body = text.substring(1);
            if (text.equals("nil")) { cursor.write(null); return; }
            switch (text.charAt(0)) {
                case 'u' -> cursor.write(new Database.Uint(Long.parseUnsignedLong(body)));
                case 'i' -> cursor.write(new Database.Int(Long.parseLong(body)));
                case 'f' -> cursor.write(new Database.Float(Double.longBitsToDouble(HexFormat.fromHexDigitsToLong(body))));
                case 'b' -> cursor.write(bytes(body));
                case 'r' -> {
                    var letters = new byte[Integer.parseInt(body)];
                    for (int i = 0; i < letters.length; i++) letters[i] = (byte) (97 + i % 26);
                    cursor.write(new Database.Bytes(letters));
                }
                case 't' -> cursor.write(new Database.Bytes(HEX.parseHex(body.substring(5)), HEX.parseHex(body.substring(0, 4))));
                default -> throw new Exception("Unknown value " + text);
            }
            return;
        }
        cursor.write(null);
        if (isMap(value.kind)) {
            init(cursor, value.kind);
            for (int i = 0; i < value.keys.size(); i++)
                writeValue(entry(cursor, value.kind, value.keys.get(i)), value.items.get(i));
        } else if (isSet(value.kind)) {
            init(cursor, value.kind);
            for (var member : value.items) addMember(cursor, value.kind, member.text.substring(1));
        } else if (value.kind.equals("[")) {
            var list = new WriteArrayList(cursor);
            for (var item : value.items) writeValue(list.appendCursor(), item);
        } else {
            var list = new WriteLinkedArrayList(cursor);
            for (var item : value.items) writeValue(list.appendCursor(), item);
        }
    }
    // Makes an empty slot a collection of this kind. An existing collection stays as it is.
    static void init(WriteCursor cursor, String kind) throws Exception {
        switch (kind) {
            case "{" -> new WriteHashMap(cursor);
            case "c{" -> new WriteCountedHashMap(cursor);
            case "o{" -> new WriteSortedMap(cursor);
            case "#{" -> new WriteHashSet(cursor);
            case "c#{" -> new WriteCountedHashSet(cursor);
            case "o#{" -> new WriteSortedSet(cursor);
            default -> throw new Exception("Unknown kind " + kind);
        }
    }
    static WriteHashMap hashMap(WriteCursor cursor, String kind) throws Exception {
        return kind.equals("{") ? new WriteHashMap(cursor) : new WriteCountedHashMap(cursor);
    }
    static WriteHashSet hashSet(WriteCursor cursor, String kind) throws Exception {
        return kind.equals("#{") ? new WriteHashSet(cursor) : new WriteCountedHashSet(cursor);
    }
    // The place for a key’s value. Hash maps store the key itself only when asked to.
    static WriteCursor entry(WriteCursor cursor, String kind, String hex) throws Exception {
        if (kind.equals("o{")) return new WriteSortedMap(cursor).putCursor(HEX.parseHex(hex));
        var map = hashMap(cursor, kind);
        var key = bytes(hex);
        if (map.getKeyCursor(key) == null) map.putKey(key, key);
        return map.putCursor(key);
    }
    static void addMember(WriteCursor cursor, String kind, String hex) throws Exception {
        if (kind.equals("o#{")) new WriteSortedSet(cursor).put(HEX.parseHex(hex));
        else hashSet(cursor, kind).put(bytes(hex));
    }

    static String kindOf(ReadCursor cursor) {
        return switch (cursor.slot().tag()) {
            case ARRAY_LIST -> "[";
            case LINKED_ARRAY_LIST -> "l[";
            case HASH_MAP -> "{";
            case COUNTED_HASH_MAP -> "c{";
            case SORTED_MAP -> "o{";
            case HASH_SET -> "#{";
            case COUNTED_HASH_SET -> "c#{";
            case SORTED_SET -> "o#{";
            default -> null;
        };
    }
    static List<String> parts(String path) {
        return Arrays.stream(path.split("/")).filter(part -> !part.isEmpty()).toList();
    }
    static WriteCursor follow(WriteCursor cursor, List<String> path) throws Exception {
        for (var part : path) {
            var kind = kindOf(cursor);
            if (isMap(kind)) cursor = entry(cursor, kind, part.substring(1));
            else if (kind.equals("[")) cursor = new WriteArrayList(cursor).putCursor(Long.parseLong(part));
            else cursor = new WriteLinkedArrayList(cursor).putCursor(Long.parseLong(part));
        }
        return cursor;
    }
    static void change(Database db, WriteCursor root, String line) throws Exception {
        var args = line.split(" ");
        var path = parts(args[1]);
        var removing = args[0].equals("remove");
        var cursor = follow(root, removing ? path.subList(0, path.size() - 1) : path);
        var kind = kindOf(cursor);
        switch (args[0]) {
            case "put" -> writeValue(cursor, new Parser(args[2]).value());
            case "add" -> {
                var value = new Parser(args[2]).value();
                if (isSet(kind)) addMember(cursor, kind, args[2].substring(1));
                else if (kind.equals("[")) writeValue(new WriteArrayList(cursor).appendCursor(), value);
                else writeValue(new WriteLinkedArrayList(cursor).appendCursor(), value);
            }
            case "drop" -> {
                var member = args[2].substring(1);
                if (kind.equals("o#{")) new WriteSortedSet(cursor).remove(HEX.parseHex(member));
                else hashSet(cursor, kind).remove(bytes(member));
            }
            case "insert" -> writeValue(new WriteLinkedArrayList(cursor).insertCursor(Long.parseLong(args[2])), new Parser(args[3]).value());
            case "keep" -> new WriteLinkedArrayList(cursor).slice(Long.parseLong(args[2]), Long.parseLong(args[3]));
            case "join" -> new WriteLinkedArrayList(cursor).concat(follow(root, parts(args[2])).slot());
            case "copy" -> {
                var slot = cursor.slot();
                // From here on, writes to the clone copy what they change.
                db.freeze();
                follow(root, parts(args[2])).write(slot);
            }
            case "remove" -> {
                var last = path.get(path.size() - 1);
                if (kind.equals("o{")) new WriteSortedMap(cursor).remove(HEX.parseHex(last.substring(1)));
                else if (isMap(kind)) hashMap(cursor, kind).remove(bytes(last.substring(1)));
                else new WriteLinkedArrayList(cursor).remove(Long.parseLong(last));
            }
            default -> throw new Exception("Unknown operation " + args[0]);
        }
    }

    static String message(Exception error) {
        var text = error.getClass().getSimpleName() + " " + (error.getMessage() == null ? "" : error.getMessage());
        return text.replaceAll("[^\\w .:’'-]", " ").trim();
    }
    static final String LISTED = "!found only by listing";

    static String readValue(ReadCursor cursor) {
        try {
            var kind = kindOf(cursor);
            var parts = new ArrayList<String>();
            if (kind == null) return readScalar(cursor);
            long count = -1;
            if (kind.equals("[")) {
                var list = new ReadArrayList(cursor);
                for (var item : list) parts.add(readValue(item));
                // Listing and looking up take different routes through the tree.
                for (int i = 0; i < parts.size(); i += 7)
                    if (!readValue(list.getCursor(i)).equals(parts.get(i))) parts.set(i, LISTED);
                count = list.count();
            } else if (kind.equals("l[")) {
                var list = new ReadLinkedArrayList(cursor);
                for (var item : list) parts.add(readValue(item));
                for (int i = 0; i < parts.size(); i += 7)
                    if (!readValue(list.getCursor(i)).equals(parts.get(i))) parts.set(i, LISTED);
                count = list.count();
            } else if (kind.equals("o#{")) {
                var set = new ReadSortedSet(cursor);
                for (var item : set) {
                    var member = item.readKeyValuePair().keyCursor;
                    parts.add(set.contains(member.readBytes(null)) ? readValue(member) : LISTED);
                }
                count = set.count();
            } else if (isSet(kind)) {
                var set = kind.equals("#{") ? new ReadHashSet(cursor) : new ReadCountedHashSet(cursor);
                for (var item : set) {
                    var member = item.readKeyValuePair().keyCursor;
                    var known = set.getCursor(new Database.Bytes(member.readBytes(null))) != null;
                    parts.add(known ? readValue(member) : LISTED);
                }
                if (set instanceof ReadCountedHashSet counted) count = counted.count();
            } else if (kind.equals("o{")) {
                var map = new ReadSortedMap(cursor);
                for (var item : map) {
                    var key = item.readKeyValuePair().keyCursor.readBytes(null);
                    var value = map.getCursor(key);
                    parts.add(HEX.formatHex(key) + "=" + (value == null ? LISTED : readValue(value)));
                }
                count = map.count();
            } else {
                var map = kind.equals("{") ? new ReadHashMap(cursor) : new ReadCountedHashMap(cursor);
                for (var item : map) {
                    var key = item.readKeyValuePair().keyCursor.readBytes(null);
                    var value = map.getCursor(new Database.Bytes(key));
                    parts.add(HEX.formatHex(key) + "=" + (value == null ? LISTED : readValue(value)));
                }
                if (map instanceof ReadCountedHashMap counted) count = counted.count();
            }
            if (count >= 0 && count != parts.size()) return "!count says " + count;
            return kind + String.join(",", parts) + (kind.endsWith("[") ? "]" : "}");
        } catch (Exception error) {
            return "!" + message(error);
        }
    }
    static String readScalar(ReadCursor cursor) throws Exception {
        switch (cursor.slot().tag()) {
            case NONE: return "nil";
            case UINT: return "u" + cursor.readUint();
            case INT: return "i" + cursor.readInt();
            case FLOAT: return "f" + HEX.toHexDigits(Double.doubleToRawLongBits(cursor.readFloat()));
            default:
        }
        var object = cursor.readBytesObject(null);
        var value = object.value();
        if (object.formatTag() != null) return "t" + HEX.formatHex(object.formatTag()) + ":" + HEX.formatHex(value);
        return value.length > 64
            ? "h" + value.length + ":" + HEX.formatHex(MessageDigest.getInstance("SHA-1").digest(value))
            : "b" + HEX.formatHex(value);
    }

    static CoreBufferedFile core(String file) throws Exception {
        return new CoreBufferedFile(new RandomAccessBufferedFile(new File(file), "rw"));
    }
    static String run(List<String> lines) throws Exception {
        var output = "";
        try (var core = core(lines.get(0).split(" ")[1])) {
            var db = new Database(core, new Hasher(MessageDigest.getInstance("SHA-1")));
            for (int i = 1; i < lines.size(); i++) {
                var args = lines.get(i).split(" ");
                if (args[0].equals("dump")) {
                    var versions = new ArrayList<String>();
                    for (var version : new ReadArrayList(db.rootCursor())) versions.add(readValue(version));
                    output = String.join("|", versions);
                } else if (args[0].equals("compact")) {
                    try (var target = core(args[1])) {
                        db.compact(target);
                    }
                } else {
                    var history = new WriteArrayList(db.rootCursor());
                    if (args[0].equals("undo")) {
                        history.append(history.getSlot(Long.parseLong(args[1])));
                        continue;
                    }
                    int start = i + 1;
                    while (!lines.get(i).equals("commit")) i++;
                    var changes = lines.subList(start, i);
                    history.appendContext(history.count() > 0 ? history.getSlot(-1) : null, (root) -> {
                        for (var line : changes) change(db, root, line);
                    });
                }
            }
        }
        return output;
    }

    public static void main(String[] args) throws Exception {
        var in = new BufferedReader(new InputStreamReader(System.in, StandardCharsets.UTF_8));
        var out = new PrintStream(new FileOutputStream(FileDescriptor.out), true, StandardCharsets.UTF_8);
        var job = new ArrayList<String>();
        for (String line; (line = in.readLine()) != null; ) {
            if (!line.equals("end")) {
                job.add(line);
                continue;
            }
            String result;
            try {
                result = "ok\t" + run(job.subList(1, job.size()));
            } catch (Exception error) {
                result = "error\t" + message(error);
            }
            out.println(job.get(0).split(" ")[1] + "\t" + result);
            job.clear();
        }
    }
}
