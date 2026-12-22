const std = @import("std");
const xitdb = @import("xitdb");
// setup
const DB = xitdb.Database(.memory, u160);
const List = DB.ArrayList(.read_write);
const Reader = DB.ArrayList(.read_only);
const Cursor = DB.Cursor(.read_write);
// end

// The recorder replays a prefix in a fresh scratch database on every step.
// setup
var arena: [65536]u8 = undefined;
// end
var stop: u32 = 0;
var data: []const u8 = &.{};
var boundary: [3]usize = undefined;
var counts: [2]u32 = undefined;

pub fn main(init: std.process.Init) !void {
    var buf: [8192]u8 = undefined;
    var stdout = std.Io.File.stdout().writer(init.io, &buf);
    const out = &stdout.interface;
    for (0..15) |step| {
        stop = @intCast(step);
        boundary = .{ 0, 0, 0 };
        try replay();
        try out.print("{x} {d},{d},{d}", .{ data, boundary[0], boundary[1], boundary[2] });
        if (step >= 12) try out.print(" before={d}", .{counts[0]});
        if (step >= 14) try out.print(" after={d}", .{counts[1]});
        try out.writeByte('\n');
    }
    try out.flush();
}

fn replay() !void {
    // setup
    var fixed = std.heap.FixedBufferAllocator.init(&arena);
    var buffer = std.Io.Writer.Allocating.init(fixed.allocator());
    defer data = buffer.written(); // hide
    var db = try DB.init(std.Io.failing, .{ .buffer = &buffer, .file_id = 1 });
    const history = try List.init(db.rootCursor()); // @0 root
    // end
    boundary[0] = buffer.written().len;
    if (stop == 0) return;

    // block
    const Fruits = struct {
        pub fn run(_: @This(), cursor: *Cursor) !void {
            const fruits = try List.init(cursor.*); // @1 v1
            if (stop == 1) return;
            try fruits.append(.{ .bytes = "apple" }); // @2
            if (stop == 2) return;
            try fruits.append(.{ .bytes = "pear" }); // @3
            if (stop == 3) return;
            try fruits.append(.{ .bytes = "grape" }); // @4
        }
    };
    try history.appendContext(.{ .slot = null }, Fruits{}); // @5
    // end
    boundary[1] = buffer.written().len;
    if (stop <= 5) return;

    // block
    const latest = try history.getSlot(-1); // @6
    if (stop == 6) return;
    const Food = struct {
        pub fn run(_: @This(), cursor: *Cursor) !void {
            const food = try List.init(cursor.*); // @7 v2
            if (stop == 7) return;
            try food.append(.{ .bytes = "eggs" }); // @8
            if (stop == 8) return;
            try food.append(.{ .bytes = "rice" }); // @9
        }
    };
    try history.appendContext(.{ .slot = latest }, Food{}); // @10
    // end
    boundary[2] = buffer.written().len;
    if (stop <= 10) return;

    // block
    const original = try Reader.init((try history.getCursor(0)).?); // @11 v1
    if (stop == 11) return;
    const before = try original.count(); // @12
    counts[0] = @intCast(before); // hide
    if (stop == 12) return;
    const current = try Reader.init((try history.getCursor(-1)).?); // @13 v2
    if (stop == 13) return;
    const after = try current.count(); // @14
    counts[1] = @intCast(after); // hide
    // end
}
