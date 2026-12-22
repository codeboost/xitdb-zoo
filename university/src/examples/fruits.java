// setup
import io.github.radarroark.xitdb.*;
import java.security.MessageDigest;
// end
import java.util.HexFormat;

class Fruits {
  private static final String[] frames = new String[15];

  public static void main(String[] args) throws Exception {
    // Previews need scratch databases. All commits and reads share one full run.
    for (int stop : new int[]{1, 2, 3, 4, 7, 8, 9, 14}) replay(stop);
    for (String frame : frames) System.out.println(frame);
  }

  private static void checkpoint(int step, RandomAccessMemory memory, String ends, String output) {
    frames[step] = HexFormat.of().formatHex(memory.toByteArray()) + " " + ends + output;
  }

  private static void replay(int stop) throws Exception {
    // setup
    var memory = new RandomAccessMemory();
    var hasher = new Hasher(MessageDigest.getInstance("SHA-1"));
    var db = new Database(new CoreMemory(memory), hasher, 1L);
    var history = new WriteArrayList(db.rootCursor()); // @0 root
    // end
    var ends = Integer.toString(memory.size());
    if (stop == 14) checkpoint(0, memory, ends, "");

    // block
    history.appendContext(null, cursor -> {
      var fruits = new WriteArrayList(cursor); // @1 v1
      if (stop == 1) return;
      fruits.append(new Database.Bytes("apple")); // @2
      if (stop == 2) return;
      fruits.append(new Database.Bytes("pear")); // @3
      if (stop == 3) return;
      fruits.append(new Database.Bytes("grape")); // @4
    }); // @5
    // end
    ends += "," + memory.size();
    if (stop < 5) {
      checkpoint(stop, memory, ends, "");
      return;
    }
    if (stop == 14) checkpoint(5, memory, ends, "");

    // block
    var latest = history.getSlot(-1); // @6
    if (stop == 14) checkpoint(6, memory, ends, ""); // hide
    history.appendContext(latest, cursor -> {
      var food = new WriteArrayList(cursor); // @7 v2
      if (stop == 7) return;
      food.append(new Database.Bytes("eggs")); // @8
      if (stop == 8) return;
      food.append(new Database.Bytes("rice")); // @9
    }); // @10
    // end
    ends += "," + memory.size();
    if (stop < 10) {
      checkpoint(stop, memory, ends, "");
      return;
    }
    checkpoint(10, memory, ends, "");

    // block
    var original = new ReadArrayList(history.getCursor(0)); // @11 v1
    checkpoint(11, memory, ends, ""); // hide
    var before = original.count(); // @12
    checkpoint(12, memory, ends, " before=" + before); // hide
    var current = new ReadArrayList(history.getCursor(-1)); // @13 v2
    checkpoint(13, memory, ends, " before=" + before); // hide
    var after = current.count(); // @14
    // end
    checkpoint(14, memory, ends, " before=" + before + " after=" + after);
  }
}
