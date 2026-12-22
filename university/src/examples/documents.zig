// setup
const std = @import("std");
const xitdb = @import("xitdb");

const DB = xitdb.Database(.memory, u160);
const Cursor = DB.Cursor(.read_write);
const Map = DB.HashMap(.read_write);
const List = DB.ArrayList(.read_write);
const ReadMap = DB.HashMap(.read_only);
const ReadList = DB.ArrayList(.read_only);

fn hash(key: []const u8) u160 {
    var digest: [20]u8 = undefined;
    std.crypto.hash.Sha1.hash(key, &digest, .{});
    return std.mem.readInt(u160, &digest, .big);
}

// Store the key as well as its hash so we can display it.
fn field(map: Map, key: []const u8) !Cursor {
    try map.putKey(hash(key), .{ .bytes = key });
    return map.putCursor(hash(key));
}

fn put(map: Map, key: []const u8, value: DB.WriteableData) !void {
    var slot = try field(map, key);
    try slot.write(value);
}
// end

var stop: usize = 0;
// setup
var buffer: std.Io.Writer.Allocating = undefined;
// end
var ends: [4]usize = undefined;
var boundary_count: usize = 0;
var result: []const u8 = "";
var scratch: [256]u8 = undefined;

fn report(comptime format: []const u8, args: anytype) !void {
    result = try std.fmt.bufPrint(&scratch, format, args);
}

fn commit() void {
    ends[boundary_count] = buffer.written().len;
    boundary_count += 1;
}

pub fn main(init: std.process.Init) !void {
    var buf: [8192]u8 = undefined;
    var stdout = std.Io.File.stdout().writer(init.io, &buf);
    const out = &stdout.interface;
    for ([_]usize{ 15, 6, 7, 25, 6, 6 }, 2..) |last, lesson| {
        for (0..last + 1) |step| {
            stop = step;
            boundary_count = 0;
            result = "";
            try replay(lesson);
            try out.print("{d} {x} {d}", .{ lesson, buffer.written(), ends[0] });
            for (ends[1..boundary_count]) |end| try out.print(",{d}", .{end});
            if (result.len > 0) try out.print(" {s}", .{result});
            try out.writeByte('\n');
        }
    }
    try out.flush();
}

// setup
var arena: [65536]u8 = undefined;
// end
fn replay(lesson: usize) !void {
    // setup
    var fixed = std.heap.FixedBufferAllocator.init(&arena);
    buffer = std.Io.Writer.Allocating.init(fixed.allocator());
    var db = try DB.init(std.Io.failing, .{ .buffer = &buffer, .file_id = 1 });
    const history = try List.init(db.rootCursor()); // @0 root
    // end
    commit();
    if (lesson == 2) return writeDocument(history);
    if (lesson == 5) return compareCopies(history);
    const step = stop;
    stop = 13;
    try writeDocument(history);
    if (lesson == 6) {
        stop = 5;
        try birthday(history);
    }
    stop = step;
    if (stop == 0) return;
    switch (lesson) {
        3 => try readDocument(history),
        4 => try birthday(history),
        6 => try restore(history),
        7 => try rollback(history),
        else => unreachable,
    }
}

// lesson 2
fn writeDocument(history: List) !void {
    if (stop == 0) return;
    // block
    const Document = struct {
        pub fn run(_: @This(), cursor: *Cursor) !void {
            const doc = try Map.init(cursor.*); // @1 v1
            if (stop == 1) return;
            const fruits = try List.init(try field(doc, "fruits")); // @2 v1.fruits
            if (stop == 2) return;
            try fruits.append(.{ .bytes = "apple" }); // @3
            if (stop == 3) return;
            try fruits.append(.{ .bytes = "pear" }); // @4
            if (stop == 4) return;
            try fruits.append(.{ .bytes = "grape" }); // @5
            if (stop == 5) return;
            const people = try List.init(try field(doc, "people")); // @6 v1.people
            if (stop == 6) return;
            const alice = try Map.init(try people.appendCursor()); // @7 v1.people.0
            if (stop == 7) return;
            try put(alice, "name", .{ .bytes = "Alice" }); // @8
            if (stop == 8) return;
            try put(alice, "age", .{ .int = 25 }); // @9
            if (stop == 9) return;
            const bob = try Map.init(try people.appendCursor()); // @10 v1.people.1
            if (stop == 10) return;
            try put(bob, "name", .{ .bytes = "Bob" }); // @11
            if (stop == 11) return;
            try put(bob, "age", .{ .int = 42 }); // @12
        }
    };
    try history.appendContext(.{ .slot = null }, Document{}); // @13
    // end
    commit();
    if (stop <= 13) return;
    // block
    const saved = try ReadMap.init((try history.getCursor(-1)).?); // @14 v1
    if (stop == 14) return;
    const count = try (try ReadList.init((try saved.getCursor(hash("people"))).?)).count(); // @15
    // end
    try report("count={d}", .{count});
}

// lesson 3
fn readDocument(history: List) !void {
    // block
    const doc = try ReadMap.init((try history.getCursor(-1)).?); // @1 v1
    if (stop == 1) return;
    const fruits = try ReadList.init((try doc.getCursor(hash("fruits"))).?); // @2 v1.fruits
    if (stop == 2) return;
    var fruit_buf: [32]u8 = undefined;
    const first = try (try fruits.getCursor(0)).?.readBytes(&fruit_buf); // @3
    // end
    try report("first={s}", .{first});
    if (stop == 3) return;

    // block
    const people = try ReadList.init((try doc.getCursor(hash("people"))).?); // @4 v1.people
    if (stop == 4) return;
    const bob = try ReadMap.init((try people.getCursor(1)).?); // @5 v1.people.1
    if (stop == 5) return;
    var name_buf: [32]u8 = undefined;
    const name = try (try bob.getCursor(hash("name"))).?.readBytes(&name_buf); // @6
    // end
    try report("first={s} name={s}", .{ first, name });
}

// lesson 4
// setup
fn ageAt(history: List, index: i65) !i64 {
    const doc = try ReadMap.init((try history.getCursor(index)).?);
    const people = try ReadList.init((try doc.getCursor(hash("people"))).?);
    const alice = try ReadMap.init((try people.getCursor(0)).?);
    return (try alice.getCursor(hash("age"))).?.readInt();
}
// end
fn birthday(history: List) !void {
    // block
    const Birthday = struct {
        pub fn run(_: @This(), cursor: *Cursor) !void {
            const doc = try Map.init(cursor.*); // @1 v2
            if (stop == 1) return;
            const people = try List.init(try doc.putCursor(hash("people"))); // @2 v2.people
            if (stop == 2) return;
            const alice = try Map.init(try people.putCursor(0)); // @3 v2.people.0
            if (stop == 3) return;
            try alice.put(hash("age"), .{ .int = 26 }); // @4
        }
    };
    try history.appendContext(.{ .slot = try history.getSlot(-1) }, Birthday{}); // @5
    // end
    commit();
    if (stop <= 5) return;
    // block
    const before = try ageAt(history, 0); // @6
    try report("before={d}", .{before}); // hide
    if (stop == 6) return;
    const after = try ageAt(history, -1); // @7
    // end
    try report("before={d} after={d}", .{ before, after });
}

// lesson 5
// setup
fn sizeOf(history: List, key: []const u8) !u64 {
    const doc = try ReadMap.init((try history.getCursor(-1)).?);
    const list = try ReadList.init((try doc.getCursor(hash(key))).?);
    return list.count();
}
// end
fn compareCopies(history: List) !void {
    // setup
    const Empty = struct {
        pub fn run(_: @This(), cursor: *Cursor) !void {
            _ = try Map.init(cursor.*);
        }
    };
    try history.appendContext(.{ .slot = null }, Empty{});
    // end
    commit();
    if (stop == 0) return;
    // block
    const Shared = struct {
        pub fn run(_: @This(), cursor: *Cursor) !void {
            const doc = try Map.init(cursor.*); // @1 v2
            if (stop == 1) return;
            const big = try List.init(try field(doc, "big")); // @2 v2.big
            if (stop == 2) return;
            try big.append(.{ .bytes = "Paris" }); // @3
            if (stop == 3) return;
            try big.append(.{ .bytes = "London" }); // @4
            if (stop == 4) return;
            var copy = try field(doc, "cities"); // @5
            if (stop == 5) return;
            try copy.write(.{ .slot = try big.slot() }); // @6
            if (stop == 6) return;
            const cities = try List.init(copy); // @7 v2.cities
            if (stop == 7) return;
            try cities.append(.{ .bytes = "Rome" }); // @8
            if (stop == 8) return;
            try cities.append(.{ .bytes = "Oslo" }); // @9
        }
    };
    try history.appendContext(.{ .slot = null }, Shared{}); // @10
    // end
    commit();
    if (stop <= 10) return;

    // block
    const original = try sizeOf(history, "big"); // @11
    try report("big={d}", .{original}); // hide
    if (stop == 11) return;
    const shared = try sizeOf(history, "cities"); // @12
    // end
    if (stop == 12) return report("big={d} cities={d}", .{ original, shared });
    result = "";

    // block
    const Frozen = struct {
        pub fn run(_: @This(), cursor: *Cursor) !void {
            const doc = try Map.init(cursor.*); // @13 v3
            if (stop == 13) return;
            const big = try List.init(try field(doc, "big")); // @14 v3.big
            if (stop == 14) return;
            try big.append(.{ .bytes = "Paris" }); // @15
            if (stop == 15) return;
            try big.append(.{ .bytes = "London" }); // @16
            if (stop == 16) return;
            var copy = try field(doc, "cities"); // @17
            if (stop == 17) return;
            try copy.write(.{ .slot = try big.slot() }); // @18
            if (stop == 18) return;
            try copy.freeze(); // @19
            if (stop == 19) return;
            const cities = try List.init(copy); // @20 v3.cities
            if (stop == 20) return;
            try cities.append(.{ .bytes = "Rome" }); // @21
            if (stop == 21) return;
            try cities.append(.{ .bytes = "Oslo" }); // @22
        }
    };
    try history.appendContext(.{ .slot = null }, Frozen{}); // @23
    // end
    commit();
    if (stop <= 23) return;

    // block
    const frozen = try sizeOf(history, "big"); // @24
    try report("big={d}", .{frozen}); // hide
    if (stop == 24) return;
    const separate = try sizeOf(history, "cities"); // @25
    // end
    try report("big={d} cities={d}", .{ frozen, separate });
}

// lesson 6
fn restore(history: List) !void {
    // block
    const saved = try history.getSlot(0); // @1 v1
    if (stop == 1) return;
    const latest = try ageAt(history, -1); // @2
    // end
    try report("latest={d}", .{latest});
    if (stop == 2) return;
    // block
    try history.append(.{ .slot = saved }); // @3
    commit(); // hide
    if (stop == 3) return;
    const restored = try ageAt(history, -1); // @4
    // end
    try report("latest={d} restored={d}", .{ latest, restored });
    if (stop == 4) return;
    // block
    const birthday_age = try ageAt(history, 1); // @5
    try report("latest={d} restored={d} birthday={d}", .{ latest, restored, birthday_age }); // hide
    if (stop == 5) return;
    const count = try history.count(); // @6
    // end
    try report("latest={d} restored={d} birthday={d} versions={d}", .{ latest, restored, birthday_age, count });
}

// lesson 7
fn rollback(history: List) !void {
    // block
    const Invalid = struct {
        pub fn run(_: @This(), cursor: *Cursor) !void {
            const doc = try Map.init(cursor.*);
            const people = try List.init(try doc.putCursor(hash("people")));
            const alice = try Map.init(try people.putCursor(0));
            try alice.put(hash("age"), .{ .int = -1 }); // @1
            if (stop == 1) return;
            return error.InvalidAge; // @2
        }
    };
    history.appendContext(.{ .slot = try history.getSlot(-1) }, Invalid{}) catch |err| {
        if (err != error.InvalidAge) return err;
        result = "status=rejected"; // hide
    };
    // end
    if (stop == 1) commit();
    if (stop <= 2) return;
    // block
    const age = try ageAt(history, -1); // @3
    try report("status=rejected age={d}", .{age}); // hide
    if (stop == 3) return;
    const versions = try history.count(); // @4
    // end
    if (stop == 4) return report("status=rejected age={d} versions={d}", .{ age, versions });
    // block
    const Valid = struct {
        pub fn run(_: @This(), cursor: *Cursor) !void {
            const doc = try Map.init(cursor.*);
            const people = try List.init(try doc.putCursor(hash("people")));
            const alice = try Map.init(try people.putCursor(0));
            try alice.put(hash("age"), .{ .int = 26 });
        }
    };
    try history.appendContext(.{ .slot = try history.getSlot(-1) }, Valid{}); // @5
    commit(); // hide
    try report("versions={d}", .{try history.count()}); // hide
    if (stop == 5) return;
    const corrected = try ageAt(history, -1); // @6
    // end
    try report("versions={d} age={d}", .{ try history.count(), corrected });
}
