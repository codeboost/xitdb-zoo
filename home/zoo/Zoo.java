import io.github.radarroark.xitdb.*;
import java.security.MessageDigest;

class Zoo {
    static void add(WriteHashMap animals, WriteSortedMap names, String kind, String name, String... foods)
            throws Exception {
        var animal = new WriteHashMap(animals.putCursor(kind));
        animal.put("name", new Database.Bytes(name));
        var eats = new WriteArrayList(animal.putCursor("eats"));
        for (var food : foods) eats.append(new Database.Bytes(food));
        names.put(name, new Database.Bytes(kind));
    }

    public static void main(String[] args) throws Exception {
        var core = new CoreMemory(new RandomAccessMemory());
        var db = new Database(core, new Hasher(MessageDigest.getInstance("SHA-1")));
        var history = new WriteArrayList(db.rootCursor());
        history.appendContext(null, cursor -> {
            var zoo = new WriteHashMap(cursor);
            var animals = new WriteHashMap(zoo.putCursor("animals"));
            var names = new WriteSortedMap(zoo.putCursor("names"));
            add(animals, names, "gecko", "Gus", "crickets", "mango");
            add(animals, names, "macaw", "Rio", "walnuts");
        });
        read(history);

        // show change
        history.appendContext(history.getSlot(-1), cursor -> {
            var zoo = new WriteHashMap(cursor);

            var animals = new WriteHashMap(zoo.putCursor("animals"));
            var rhino = new WriteHashMap(animals.putCursor("rhino"));
            rhino.put("name", new Database.Bytes("Otis"));

            // the index: names in order, each with the animal it belongs to
            var names = new WriteSortedMap(zoo.putCursor("names"));
            names.put("Otis", new Database.Bytes("rhino"));
        });
        // end

        var zoo = new ReadHashMap(history.getCursor(-1));
        for (var entry : new ReadSortedMap(zoo.getCursor("names"))) {
            var pair = entry.readKeyValuePair();
            System.out.println(new String(pair.keyCursor.readBytes(99L)) + " "
                    + new String(pair.valueCursor.readBytes(99L)));
        }
    }

    static void read(WriteArrayList history) throws Exception {
        // show read
        // -1 is the latest version of the zoo
        var zoo = new ReadHashMap(history.getCursor(-1));
        var animals = new ReadHashMap(zoo.getCursor("animals"));
        var gecko = new ReadHashMap(animals.getCursor("gecko"));
        var eats = new ReadArrayList(gecko.getCursor("eats"));
        // end
        for (var food : eats) System.out.println(new String(food.readBytes(99L)));
    }
}
