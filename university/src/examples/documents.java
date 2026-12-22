// setup
import io.github.radarroark.xitdb.*;
import java.security.MessageDigest;
import static java.nio.charset.StandardCharsets.UTF_8;
// end
import java.util.HexFormat;
import java.util.LinkedHashMap;

class Documents {
  public static void main(String[] args) throws Exception {
    int[] last = {15, 6, 7, 25, 6, 6};
    for (int i = 0; i < last.length; i++) {
      for (int step = 0; step <= last[i]; step++) {
        var frame = new Documents();
        frame.replay(i + 2, step);
        var bytes = HexFormat.of().formatHex(frame.memory.toByteArray());
        System.out.print((i + 2) + " " + bytes + " " + frame.ends);
        frame.output.forEach((key, value) -> System.out.print(" " + key + "=" + value));
        System.out.println();
      }
    }
  }

  // setup
  final RandomAccessMemory memory = new RandomAccessMemory();
  final Hasher hasher = new Hasher(MessageDigest.getInstance("SHA-1"));
  final Database db = new Database(new CoreMemory(memory), hasher, 1L);
  final WriteArrayList history = new WriteArrayList(db.rootCursor()); // @0 root
  // end
  final LinkedHashMap<String,Object> output = new LinkedHashMap<>();
  String ends = Integer.toString(memory.size());

  Documents() throws Exception {}

  void commit() {
    ends += "," + memory.size();
  }

  // lesson 2
  void writeDocument(int stop) throws Exception {
    // block
    history.appendContext(null, cursor -> {
      var doc = new WriteHashMap(cursor); // @1 v1
      if (stop == 1) return;
      var fruits = new WriteArrayList(doc.putCursor("fruits")); // @2 v1.fruits
      if (stop == 2) return;
      fruits.append(new Database.Bytes("apple")); // @3
      if (stop == 3) return;
      fruits.append(new Database.Bytes("pear")); // @4
      if (stop == 4) return;
      fruits.append(new Database.Bytes("grape")); // @5
      if (stop == 5) return;
      var people = new WriteArrayList(doc.putCursor("people")); // @6 v1.people
      if (stop == 6) return;
      var alice = new WriteHashMap(people.appendCursor()); // @7 v1.people.0
      if (stop == 7) return;
      alice.put("name", new Database.Bytes("Alice")); // @8
      if (stop == 8) return;
      alice.put("age", new Database.Int(25)); // @9
      if (stop == 9) return;
      var bob = new WriteHashMap(people.appendCursor()); // @10 v1.people.1
      if (stop == 10) return;
      bob.put("name", new Database.Bytes("Bob")); // @11
      if (stop == 11) return;
      bob.put("age", new Database.Int(42)); // @12
    }); // @13
    // end
    commit();
  }

  void replay(int lesson, int stop) throws Exception {
    if (lesson == 2) {
      if (stop > 0) writeDocument(stop);
      if (stop < 14) return;
      // block
      var saved = new ReadHashMap(history.getCursor(-1)); // @14 v1
      if (stop == 14) return;
      var count = new ReadArrayList(saved.getCursor("people")).count(); // @15
      // end
      output.put("count", count);
      return;
    }

    if (lesson != 5) writeDocument(13);
    if (lesson == 3) {
      if (stop == 0) return;
      // lesson 3
      // block
      var doc = new ReadHashMap(history.getCursor(-1)); // @1 v1
      if (stop == 1) return;
      var fruits = new ReadArrayList(doc.getCursor("fruits")); // @2 v1.fruits
      if (stop == 2) return;
      var first = new String(fruits.getCursor(0).readBytes(1024L), UTF_8); // @3
      // end
      output.put("first", first);
      if (stop == 3) return;

      // block
      var people = new ReadArrayList(doc.getCursor("people")); // @4 v1.people
      if (stop == 4) return;
      var bob = new ReadHashMap(people.getCursor(1)); // @5 v1.people.1
      if (stop == 5) return;
      var name = new String(bob.getCursor("name").readBytes(1024L), UTF_8); // @6
      // end
      output.put("name", name);
      return;
    }

    if (lesson == 4) changeAge(stop);
    else if (lesson == 5) compareCopies(stop);
    else if (lesson == 6) restore(stop);
    else if (lesson == 7) rollback(stop);
  }

  // lesson 4
  // setup
  long ageAt(int index) throws Exception {
    var doc = new ReadHashMap(history.getCursor(index));
    var people = new ReadArrayList(doc.getCursor("people"));
    var alice = new ReadHashMap(people.getCursor(0));
    return alice.getCursor("age").readInt();
  }
  // end
  void birthday(int stop) throws Exception {
    // block
    history.appendContext(history.getSlot(-1), cursor -> {
      var doc = new WriteHashMap(cursor); // @1 v2
      if (stop == 1) return;
      var people = new WriteArrayList(doc.putCursor("people")); // @2 v2.people
      if (stop == 2) return;
      var alice = new WriteHashMap(people.putCursor(0)); // @3 v2.people.0
      if (stop == 3) return;
      alice.put("age", new Database.Int(26)); // @4
    }); // @5
    // end
    commit();
  }

  void changeAge(int stop) throws Exception {
    if (stop > 0) birthday(stop);
    if (stop <= 5) return;
    // block
    var before = ageAt(0); // @6
    output.put("before", before); // hide
    if (stop == 6) return;
    var after = ageAt(-1); // @7
    // end
    output.put("after", after);
  }

  // lesson 5
  // setup
  long sizeOf(String key) throws Exception {
    var doc = new ReadHashMap(history.getCursor(-1));
    return new ReadArrayList(doc.getCursor(key)).count();
  }
  // end
  void compareCopies(int stop) throws Exception {
    // setup
    history.appendContext(null, cursor -> new WriteHashMap(cursor));
    // end
    commit();
    if (stop == 0) return;
    // block
    history.appendContext(null, cursor -> {
      var doc = new WriteHashMap(cursor); // @1 v2
      if (stop == 1) return;
      var big = new WriteArrayList(doc.putCursor("big")); // @2 v2.big
      if (stop == 2) return;
      big.append(new Database.Bytes("Paris")); // @3
      if (stop == 3) return;
      big.append(new Database.Bytes("London")); // @4
      if (stop == 4) return;
      var copy = doc.putCursor("cities"); // @5
      if (stop == 5) return;
      copy.write(big.slot()); // @6
      if (stop == 6) return;
      var cities = new WriteArrayList(copy); // @7 v2.cities
      if (stop == 7) return;
      cities.append(new Database.Bytes("Rome")); // @8
      if (stop == 8) return;
      cities.append(new Database.Bytes("Oslo")); // @9
    }); // @10
    // end
    commit();
    if (stop <= 10) return;

    // block
    var original = sizeOf("big"); // @11
    output.put("big", original); // hide
    if (stop == 11) return;
    var shared = sizeOf("cities"); // @12
    // end
    output.put("cities", shared);
    if (stop == 12) return;
    output.remove("big");
    output.remove("cities");

    // block
    history.appendContext(null, cursor -> {
      var doc = new WriteHashMap(cursor); // @13 v3
      if (stop == 13) return;
      var big = new WriteArrayList(doc.putCursor("big")); // @14 v3.big
      if (stop == 14) return;
      big.append(new Database.Bytes("Paris")); // @15
      if (stop == 15) return;
      big.append(new Database.Bytes("London")); // @16
      if (stop == 16) return;
      var copy = doc.putCursor("cities"); // @17
      if (stop == 17) return;
      copy.write(big.slot()); // @18
      if (stop == 18) return;
      copy.freeze(); // @19
      if (stop == 19) return;
      var cities = new WriteArrayList(copy); // @20 v3.cities
      if (stop == 20) return;
      cities.append(new Database.Bytes("Rome")); // @21
      if (stop == 21) return;
      cities.append(new Database.Bytes("Oslo")); // @22
    }); // @23
    // end
    commit();
    if (stop <= 23) return;

    // block
    var frozen = sizeOf("big"); // @24
    output.put("big", frozen); // hide
    if (stop == 24) return;
    var separate = sizeOf("cities"); // @25
    // end
    output.put("cities", separate);
  }

  // lesson 6
  void restore(int stop) throws Exception {
    birthday(5);
    if (stop == 0) return;
    // block
    var saved = history.getSlot(0); // @1 v1
    if (stop == 1) return;
    var latest = ageAt(-1); // @2
    // end
    output.put("latest", latest);
    if (stop == 2) return;
    // block
    history.append(saved); // @3
    commit(); // hide
    if (stop == 3) return;
    var restored = ageAt(-1); // @4
    // end
    output.put("restored", restored);
    if (stop == 4) return;
    // block
    var birthdayAge = ageAt(1); // @5
    output.put("birthday", birthdayAge); // hide
    if (stop == 5) return;
    var versions = history.count(); // @6
    // end
    output.put("versions", versions);
  }

  // lesson 7
  void rollback(int stop) throws Exception {
    if (stop == 0) return;
    // block
    try {
      history.appendContext(history.getSlot(-1), cursor -> {
        var doc = new WriteHashMap(cursor);
        var people = new WriteArrayList(doc.putCursor("people"));
        var alice = new WriteHashMap(people.putCursor(0));
        alice.put("age", new Database.Int(-1)); // @1
        if (stop == 1) return;
        throw new IllegalArgumentException("Invalid age"); // @2
      });
    } catch (IllegalArgumentException error) {
      if (!"Invalid age".equals(error.getMessage())) throw error;
      output.put("status", "rejected"); // hide
    }
    // end
    if (stop == 1) commit();
    if (stop <= 2) return;

    // block
    var age = ageAt(-1); // @3
    output.put("age", age); // hide
    if (stop == 3) return;
    var versions = history.count(); // @4
    // end
    output.put("versions", versions);
    if (stop == 4) return;

    // block
    history.appendContext(history.getSlot(-1), cursor -> {
      var doc = new WriteHashMap(cursor);
      var people = new WriteArrayList(doc.putCursor("people"));
      var alice = new WriteHashMap(people.putCursor(0));
      alice.put("age", new Database.Int(26));
    }); // @5
    commit(); // hide
    output.remove("status"); // hide
    output.put("versions", history.count()); // hide
    output.remove("age"); // hide
    if (stop == 5) return;
    var corrected = ageAt(-1); // @6
    // end
    output.put("age", corrected);
  }
}
