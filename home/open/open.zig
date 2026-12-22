const std = @import("std");
const xitdb = @import("xitdb");

const DB = xitdb.Database(.buffered_file, u160);

fn hash(key: []const u8) u160 {
    var digest: [std.crypto.hash.Sha1.digest_length]u8 = undefined;
    std.crypto.hash.Sha1.hash(key, &digest, .{});
    return std.mem.readInt(u160, &digest, .big);
}

pub fn main(init: std.process.Init) !void {
    const io = init.io;
    const allocator = init.gpa;
    // show
    const file = try std.Io.Dir.cwd().openFile(io, "zoo.db", .{});
    defer file.close(io);
    var buffer = std.Io.Writer.Allocating.init(allocator);
    defer buffer.deinit();
    var db = try DB.init(io, .{ .file = file, .buffer = &buffer });

    // every entry in the history is a version you made
    const history = try DB.ArrayList(.read_only).init(db.rootCursor().readOnly());
    var versions = try history.iterator();
    while (try versions.next()) |version| {
        const moment = try DB.HashMap(.read_only).init(version);
        var change: [64]u8 = undefined;
        const text = try (try moment.getCursor(hash("change"))).?.readBytes(&change);
        const blocks = try DB.CountedHashMap(.read_only).init((try moment.getCursor(hash("blocks"))).?);
        std.debug.print("{s} {d}\n", .{ text, try blocks.count() });
    }
    // end
}
