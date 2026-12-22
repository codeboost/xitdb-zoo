import io.github.radarroark.xitdb.*;
import java.io.File;
import java.security.MessageDigest;

class Open {
    public static void main(String[] args) throws Exception {
        // show
        var file = new RandomAccessBufferedFile(new File("zoo.db"), "r");
        try (var core = new CoreBufferedFile(file)) {
            var hasher = new Hasher(MessageDigest.getInstance("SHA-1"));
            var db = new Database(core, hasher);

            // every entry in the history is a version you made
            for (var version : new ReadArrayList(db.rootCursor())) {
                var moment = new ReadHashMap(version);
                var change = moment.getCursor("change").readBytes(1024L);
                var blocks = new ReadCountedHashMap(moment.getCursor("blocks"));
                System.out.println(new String(change) + " " + blocks.count());
            }
        }
        // end
    }
}
