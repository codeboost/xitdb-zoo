const std = @import("std");
const xitdb = @import("xitdb");

const DB = xitdb.Database(.memory, u160);
const Cursor = DB.Cursor(.read_write);
const Map = DB.HashMap(.read_write);
const List = DB.ArrayList(.read_write);
const SortedMap = DB.SortedMap(.read_write);
const ReadMap = DB.HashMap(.read_only);
const ReadList = DB.ArrayList(.read_only);

fn hash(key: []const u8) u160 {
    var digest: [std.crypto.hash.Sha1.digest_length]u8 = undefined;
    std.crypto.hash.Sha1.hash(key, &digest, .{});
    return std.mem.readInt(u160, &digest, .big);
}

const OpenZoo = struct {
    pub fn run(_: @This(), cursor: *Cursor) !void {
        const zoo = try Map.init(cursor.*);
        const animals = try Map.init(try zoo.putCursor(hash("animals")));
        const names = try SortedMap.init(try zoo.putCursor(hash("names")));
        try add(animals, names, "gecko", "Gus", &.{ "crickets", "mango" });
        try add(animals, names, "macaw", "Rio", &.{"walnuts"});
    }
    fn add(animals: Map, names: SortedMap, kind: []const u8, name: []const u8, foods: []const []const u8) !void {
        const animal = try Map.init(try animals.putCursor(hash(kind)));
        try animal.put(hash("name"), .{ .bytes = name });
        const eats = try List.init(try animal.putCursor(hash("eats")));
        for (foods) |food| try eats.append(.{ .bytes = food });
        try names.put(name, .{ .bytes = kind });
    }
};

pub fn main(init: std.process.Init) !void {
    var buffer = std.Io.Writer.Allocating.init(init.gpa);
    defer buffer.deinit();
    var db = try DB.init(init.io, .{ .buffer = &buffer, .max_size = 100_000 });
    const history = try List.init(db.rootCursor());
    try history.appendContext(.{ .slot = null }, OpenZoo{});

    var text: [64]u8 = undefined;
    {
        // show read
        // -1 is the latest version of the zoo
        const zoo = try ReadMap.init((try history.getCursor(-1)).?);
        const animals = try ReadMap.init((try zoo.getCursor(hash("animals"))).?);
        const gecko = try ReadMap.init((try animals.getCursor(hash("gecko"))).?);
        const eats = try ReadList.init((try gecko.getCursor(hash("eats"))).?);
        // end
        var foods = try eats.iterator();
        while (try foods.next()) |food| std.debug.print("{s}\n", .{try food.readBytes(&text)});
    }

    // show change
    const AddOtis = struct {
        pub fn run(_: @This(), cursor: *Cursor) !void {
            const zoo = try Map.init(cursor.*);

            const animals = try Map.init(try zoo.putCursor(hash("animals")));
            const rhino = try Map.init(try animals.putCursor(hash("rhino")));
            try rhino.put(hash("name"), .{ .bytes = "Otis" });

            // the index: names in order, each with the animal it belongs to
            const names = try SortedMap.init(try zoo.putCursor(hash("names")));
            try names.put("Otis", .{ .bytes = "rhino" });
        }
    };
    try history.appendContext(.{ .slot = try history.getSlot(-1) }, AddOtis{});
    // end

    const zoo = try ReadMap.init((try history.getCursor(-1)).?);
    const names = try DB.SortedMap(.read_only).init((try zoo.getCursor(hash("names"))).?);
    var entries = try names.iterator();
    while (try entries.next()) |entry| {
        const pair = try entry.readKeyValuePair();
        std.debug.print("{s} ", .{try pair.key_cursor.readBytes(&text)});
        std.debug.print("{s}\n", .{try pair.value_cursor.readBytes(&text)});
    }
}
