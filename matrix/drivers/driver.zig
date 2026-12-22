// Runs matrix scripts with xitdb for Zig. See driver.ts, which this follows.
const std = @import("std");
const xitdb = @import("xitdb");

const DB = xitdb.Database(.buffered_file, u160);
const Allocator = std.mem.Allocator;
const Cursor = DB.Cursor(.read_write);
const ReadCursor = DB.Cursor(.read_only);
const Text = []const u8;
const Lines = []const Text;

fn hash(bytes: Text) u160 {
    var digest: [20]u8 = undefined;
    std.crypto.hash.Sha1.hash(bytes, &digest, .{});
    return std.mem.readInt(u160, &digest, .big);
}
fn fromHex(gpa: Allocator, hex: Text) !Text {
    return std.fmt.hexToBytes(try gpa.alloc(u8, hex.len / 2), hex);
}

// A parsed value: a scalar's text, or a collection's kind with its items and keys.
const Node = struct {
    text: Text = "",
    kind: Text = "",
    items: std.ArrayList(Node) = .empty,
    keys: std.ArrayList(Text) = .empty,
};
fn isSet(kind: Text) bool {
    return std.mem.findScalar(u8, kind, '#') != null;
}
fn isMap(kind: Text) bool {
    return std.mem.endsWith(u8, kind, "{") and !isSet(kind);
}
fn is(a: Text, b: Text) bool {
    return std.mem.eql(u8, a, b);
}
fn parse(gpa: Allocator, source: Text, at: *usize) !Node {
    const start = at.*;
    while (at.* < source.len and std.mem.findScalar(u8, "[{,]}=", source[at.*]) == null) at.* += 1;
    if (at.* == source.len or (source[at.*] != '[' and source[at.*] != '{'))
        return .{ .text = source[start..at.*] };
    at.* += 1;
    var node = Node{ .kind = source[start..at.*] };
    while (source[at.*] != ']' and source[at.*] != '}') {
        if (source[at.*] == ',') at.* += 1;
        var item = try parse(gpa, source, at);
        if (isMap(node.kind)) {
            try node.keys.append(gpa, try fromHex(gpa, item.text));
            at.* += 1;
            item = try parse(gpa, source, at);
        }
        try node.items.append(gpa, item);
    }
    at.* += 1;
    return node;
}

fn scalar(gpa: Allocator, text: Text) !DB.WriteableData {
    if (is(text, "nil")) return .{ .slot = null };
    const body = text[1..];
    return switch (text[0]) {
        'u' => .{ .uint = try std.fmt.parseInt(u64, body, 10) },
        'i' => .{ .int = try std.fmt.parseInt(i64, body, 10) },
        'f' => .{ .float = @bitCast(try std.fmt.parseInt(u64, body, 16)) },
        'b' => .{ .bytes = try fromHex(gpa, body) },
        'r' => {
            const letters = try gpa.alloc(u8, try std.fmt.parseInt(usize, body, 10));
            for (letters, 0..) |*letter, i| letter.* = 'a' + @as(u8, @intCast(i % 26));
            return .{ .bytes = letters };
        },
        't' => {
            const tag = try fromHex(gpa, body[0..4]);
            return .{ .bytes_object = .{ .value = try fromHex(gpa, body[5..]), .format_tag = tag[0..2].* } };
        },
        else => error.UnknownValue,
    };
}
fn writeValue(gpa: Allocator, target: Cursor, node: Node) !void {
    var cursor = target;
    if (node.kind.len == 0) return cursor.write(try scalar(gpa, node.text));
    try cursor.write(.{ .slot = null });
    if (isMap(node.kind)) {
        try init(cursor, node.kind);
        for (node.items.items, node.keys.items) |item, key|
            try writeValue(gpa, try entry(cursor, node.kind, key), item);
    } else if (isSet(node.kind)) {
        try init(cursor, node.kind);
        for (node.items.items) |member|
            try addMember(cursor, node.kind, try fromHex(gpa, member.text[1..]));
    } else if (is(node.kind, "[")) {
        const list = try DB.ArrayList(.read_write).init(cursor);
        for (node.items.items) |item| try writeValue(gpa, try list.appendCursor(), item);
    } else {
        const list = try DB.LinkedArrayList(.read_write).init(cursor);
        for (node.items.items) |item| try writeValue(gpa, try list.appendCursor(), item);
    }
}
// Makes an empty slot a collection of this kind. An existing collection stays as it is.
fn init(cursor: Cursor, kind: Text) !void {
    if (is(kind, "{")) _ = try DB.HashMap(.read_write).init(cursor);
    if (is(kind, "c{")) _ = try DB.CountedHashMap(.read_write).init(cursor);
    if (is(kind, "o{")) _ = try DB.SortedMap(.read_write).init(cursor);
    if (is(kind, "#{")) _ = try DB.HashSet(.read_write).init(cursor);
    if (is(kind, "c#{")) _ = try DB.CountedHashSet(.read_write).init(cursor);
    if (is(kind, "o#{")) _ = try DB.SortedSet(.read_write).init(cursor);
}
// The place for a key's value. Hash maps store the key itself only when asked to.
fn entry(cursor: Cursor, kind: Text, key: Text) !Cursor {
    if (is(kind, "o{")) return (try DB.SortedMap(.read_write).init(cursor)).putCursor(key);
    if (is(kind, "{")) return keyed(try DB.HashMap(.read_write).init(cursor), key);
    return keyed(try DB.CountedHashMap(.read_write).init(cursor), key);
}
fn keyed(map: anytype, key: Text) !Cursor {
    if (try map.getKeyCursor(hash(key)) == null) try map.putKey(hash(key), .{ .bytes = key });
    return map.putCursor(hash(key));
}
fn addMember(cursor: Cursor, kind: Text, member: Text) !void {
    if (is(kind, "o#{")) {
        try (try DB.SortedSet(.read_write).init(cursor)).put(member);
    } else if (is(kind, "#{")) {
        try (try DB.HashSet(.read_write).init(cursor)).put(hash(member), .{ .bytes = member });
    } else try (try DB.CountedHashSet(.read_write).init(cursor)).put(hash(member), .{ .bytes = member });
}

fn kindOf(cursor: anytype) !Text {
    return switch ((try cursor.slot()).tag) {
        .array_list => "[",
        .linked_array_list => "l[",
        .hash_map => "{",
        .counted_hash_map => "c{",
        .sorted_map => "o{",
        .hash_set => "#{",
        .counted_hash_set => "c#{",
        .sorted_set => "o#{",
        else => "",
    };
}
fn split(gpa: Allocator, text: Text, separator: u8) !Lines {
    var parts: std.ArrayList(Text) = .empty;
    var rest = std.mem.tokenizeScalar(u8, text, separator);
    while (rest.next()) |part| try parts.append(gpa, part);
    return parts.items;
}
fn follow(gpa: Allocator, root: Cursor, path: Lines) !Cursor {
    var cursor = root;
    for (path) |part| {
        const kind = try kindOf(cursor);
        if (isMap(kind)) {
            cursor = try entry(cursor, kind, try fromHex(gpa, part[1..]));
            continue;
        }
        const index = try std.fmt.parseInt(i64, part, 10);
        cursor = if (is(kind, "["))
            try (try DB.ArrayList(.read_write).init(cursor)).putCursor(index)
        else
            try (try DB.LinkedArrayList(.read_write).init(cursor)).putCursor(index);
    }
    return cursor;
}
fn change(gpa: Allocator, db: *DB, root: Cursor, line: Text) !void {
    const args = try split(gpa, line, ' ');
    const op = args[0];
    const path = try split(gpa, args[1], '/');
    const removing = is(op, "remove");
    var cursor = try follow(gpa, root, if (removing) path[0 .. path.len - 1] else path);
    const kind = try kindOf(cursor);
    var at: usize = 0;
    if (removing) {
        const last = path[path.len - 1];
        if (!isMap(kind)) {
            const list = try DB.LinkedArrayList(.read_write).init(cursor);
            return list.remove(try std.fmt.parseInt(i64, last, 10));
        }
        const key = try fromHex(gpa, last[1..]);
        if (is(kind, "o{")) {
            _ = try (try DB.SortedMap(.read_write).init(cursor)).remove(key);
        } else if (is(kind, "{")) {
            _ = try (try DB.HashMap(.read_write).init(cursor)).remove(hash(key));
        } else _ = try (try DB.CountedHashMap(.read_write).init(cursor)).remove(hash(key));
    } else if (is(op, "put")) {
        try writeValue(gpa, cursor, try parse(gpa, args[2], &at));
    } else if (is(op, "add")) {
        if (isSet(kind)) return addMember(cursor, kind, try fromHex(gpa, args[2][1..]));
        const item = if (is(kind, "["))
            try (try DB.ArrayList(.read_write).init(cursor)).appendCursor()
        else
            try (try DB.LinkedArrayList(.read_write).init(cursor)).appendCursor();
        try writeValue(gpa, item, try parse(gpa, args[2], &at));
    } else if (is(op, "drop")) {
        const member = try fromHex(gpa, args[2][1..]);
        if (is(kind, "o#{")) {
            _ = try (try DB.SortedSet(.read_write).init(cursor)).remove(member);
        } else if (is(kind, "#{")) {
            _ = try (try DB.HashSet(.read_write).init(cursor)).remove(hash(member));
        } else _ = try (try DB.CountedHashSet(.read_write).init(cursor)).remove(hash(member));
    } else if (is(op, "copy")) {
        const slot = try cursor.slot();
        // From here on, writes to the clone copy what they change.
        try db.freeze();
        cursor = try follow(gpa, root, try split(gpa, args[2], '/'));
        try cursor.write(.{ .slot = slot });
    } else {
        const list = try DB.LinkedArrayList(.read_write).init(cursor);
        if (is(op, "insert")) {
            const item = try list.insertCursor(try std.fmt.parseInt(i64, args[2], 10));
            try writeValue(gpa, item, try parse(gpa, args[3], &at));
        } else if (is(op, "keep")) {
            try list.slice(try std.fmt.parseInt(u64, args[2], 10), try std.fmt.parseInt(u64, args[3], 10));
        } else if (is(op, "join")) {
            try list.concat(try (try follow(gpa, root, try split(gpa, args[2], '/'))).slot());
        } else return error.UnknownOperation;
    }
}

const listed = "!found only by listing";
fn readValue(gpa: Allocator, cursor: ReadCursor) Allocator.Error!Text {
    return readAny(gpa, cursor) catch |err| switch (err) {
        error.OutOfMemory => error.OutOfMemory,
        else => std.fmt.allocPrint(gpa, "!{s}", .{@errorName(err)}),
    };
}
fn readAny(gpa: Allocator, cursor: ReadCursor) anyerror!Text {
    const kind = try kindOf(cursor);
    if (kind.len == 0) return readScalar(gpa, cursor);
    if (is(kind, "[")) return readList(gpa, kind, try DB.ArrayList(.read_only).init(cursor));
    if (is(kind, "l[")) return readList(gpa, kind, try DB.LinkedArrayList(.read_only).init(cursor));
    if (is(kind, "{")) return readKeyed(gpa, kind, try DB.HashMap(.read_only).init(cursor));
    if (is(kind, "c{")) return readKeyed(gpa, kind, try DB.CountedHashMap(.read_only).init(cursor));
    if (is(kind, "o{")) return readKeyed(gpa, kind, try DB.SortedMap(.read_only).init(cursor));
    if (is(kind, "#{")) return readKeyed(gpa, kind, try DB.HashSet(.read_only).init(cursor));
    if (is(kind, "c#{")) return readKeyed(gpa, kind, try DB.CountedHashSet(.read_only).init(cursor));
    return readKeyed(gpa, kind, try DB.SortedSet(.read_only).init(cursor));
}
fn readList(gpa: Allocator, kind: Text, list: anytype) !Text {
    var parts: std.ArrayList(Text) = .empty;
    var items = try list.iterator();
    while (try items.next()) |item| try parts.append(gpa, try readValue(gpa, item));
    // Listing and looking up take different routes through the tree.
    var i: usize = 0;
    while (i < parts.items.len) : (i += 7) {
        const item = (try list.getCursor(@intCast(i))) orelse return error.MissingItem;
        if (!is(try readValue(gpa, item), parts.items[i])) parts.items[i] = listed;
    }
    return finish(gpa, kind, list, parts.items);
}
fn readKeyed(gpa: Allocator, kind: Text, coll: anytype) !Text {
    var parts: std.ArrayList(Text) = .empty;
    const Coll = @TypeOf(coll);
    const sorted_set = Coll == DB.SortedSet(.read_only);
    const sorted = sorted_set or Coll == DB.SortedMap(.read_only);
    var pairs = try coll.iterator();
    while (try pairs.next()) |item| {
        const member = (try item.readKeyValuePair()).key_cursor;
        const key = try member.readBytesAlloc(gpa, null);
        const found: ?ReadCursor = if (sorted_set)
            (if (try coll.contains(key)) member else null)
        else
            try coll.getCursor(if (sorted) key else hash(key));
        const value = if (found == null)
            listed
        else
            try readValue(gpa, if (isSet(kind)) member else found.?);
        try parts.append(gpa, if (isSet(kind)) value else try std.fmt.allocPrint(gpa, "{x}={s}", .{ key, value }));
    }
    return finish(gpa, kind, coll, parts.items);
}
fn finish(gpa: Allocator, kind: Text, coll: anytype, parts: Lines) !Text {
    if (@hasDecl(@TypeOf(coll), "count")) {
        const count = try coll.count();
        if (count != parts.len) return std.fmt.allocPrint(gpa, "!count says {d}", .{count});
    }
    const end = if (std.mem.endsWith(u8, kind, "[")) "]" else "}";
    return std.mem.concat(gpa, u8, &.{ kind, try std.mem.join(gpa, ",", parts), end });
}
fn readScalar(gpa: Allocator, cursor: ReadCursor) !Text {
    switch ((try cursor.slot()).tag) {
        .none => return "nil",
        .uint => return std.fmt.allocPrint(gpa, "u{d}", .{try cursor.readUint()}),
        .int => return std.fmt.allocPrint(gpa, "i{d}", .{try cursor.readInt()}),
        .float => {
            const bits: u64 = @bitCast(try cursor.readFloat());
            return std.fmt.allocPrint(gpa, "f{x:0>16}", .{bits});
        },
        else => {},
    }
    const object = try cursor.readBytesObjectAlloc(gpa, null);
    if (object.format_tag) |tag|
        return std.fmt.allocPrint(gpa, "t{x}:{x}", .{ &tag, object.value });
    if (object.value.len > 64)
        return std.fmt.allocPrint(gpa, "h{d}:{x:0>40}", .{ object.value.len, hash(object.value) });
    return std.fmt.allocPrint(gpa, "b{x}", .{object.value});
}

const Transaction = struct {
    gpa: Allocator,
    db: *DB,
    changes: Lines,
    pub fn run(self: @This(), cursor: *Cursor) !void {
        for (self.changes) |line| try change(self.gpa, self.db, cursor.*, line);
    }
};
const File = struct {
    file: std.Io.File,
    buffer: std.Io.Writer.Allocating,
    fn open(io: std.Io, gpa: Allocator, path: Text) !File {
        return .{
            .file = try std.Io.Dir.cwd().createFile(io, path, .{ .read = true, .truncate = false }),
            .buffer = .init(gpa),
        };
    }
};
fn run(io: std.Io, gpa: Allocator, lines: Lines) !Text {
    var output: Text = "";
    var file = try File.open(io, gpa, (try split(gpa, lines[0], ' '))[1]);
    defer file.file.close(io);
    var db = try DB.init(io, .{ .file = file.file, .buffer = &file.buffer });
    var i: usize = 1;
    while (i < lines.len) : (i += 1) {
        const args = try split(gpa, lines[i], ' ');
        if (is(args[0], "dump")) {
            const history = try DB.ArrayList(.read_only).init(db.rootCursor().readOnly());
            var parts: std.ArrayList(Text) = .empty;
            var versions = try history.iterator();
            while (try versions.next()) |version| try parts.append(gpa, try readValue(gpa, version));
            output = try std.mem.join(gpa, "|", parts.items);
            continue;
        }
        if (is(args[0], "compact")) {
            var target = try File.open(io, gpa, args[1]);
            defer target.file.close(io);
            var offsets = std.AutoHashMap(u64, u64).init(gpa);
            _ = try db.compact(.buffered_file, .{ .file = target.file, .buffer = &target.buffer }, &offsets);
            continue;
        }
        const history = try DB.ArrayList(.read_write).init(db.rootCursor());
        if (is(args[0], "undo")) {
            try history.append(.{ .slot = try history.getSlot(try std.fmt.parseInt(i64, args[1], 10)) });
            continue;
        }
        const start = i + 1;
        while (!is(lines[i], "commit")) i += 1;
        const latest = if (try history.count() > 0) try history.getSlot(-1) else null;
        try history.appendContext(.{ .slot = latest }, Transaction{ .gpa = gpa, .db = &db, .changes = lines[start..i] });
    }
    return output;
}

pub fn main(init_args: std.process.Init) !void {
    const io = init_args.io;
    var buffer: [4096]u8 = undefined;
    var stdin = std.Io.File.stdin().reader(io, &buffer);
    const input = try stdin.interface.allocRemaining(init_args.gpa, .unlimited);
    defer init_args.gpa.free(input);
    var out_buffer: [4096]u8 = undefined;
    var stdout = std.Io.File.stdout().writerStreaming(io, &out_buffer);
    var jobs = std.mem.tokenizeSequence(u8, input, "\nend\n");
    while (jobs.next()) |text| {
        var arena = std.heap.ArenaAllocator.init(init_args.gpa);
        defer arena.deinit();
        const gpa = arena.allocator();
        const lines = try split(gpa, text, '\n');
        const id = (try split(gpa, lines[0], ' '))[1];
        if (run(io, gpa, lines[1..])) |output| {
            try stdout.interface.print("{s}\tok\t{s}\n", .{ id, output });
        } else |err| try stdout.interface.print("{s}\terror\t{s}\n", .{ id, @errorName(err) });
        try stdout.interface.flush();
    }
}
