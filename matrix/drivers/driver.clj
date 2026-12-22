;; Runs matrix scripts with xitdb-clj, on plain Clojure values. See driver.ts for the jobs.
(ns driver
  (:require [clojure.string :as str]
            [xitdb.db :as xdb])
  (:import [java.nio ByteBuffer]
           [java.nio.charset CharacterCodingException StandardCharsets]
           [java.security MessageDigest]
           [java.util HexFormat]
           [xitdb.linked_list XITDBLinkedArrayList XITDBWriteLinkedArrayList]))

(set! *warn-on-reflection* true)

(def ^HexFormat hex (HexFormat/of))
(def ^:dynamic *clojure-mode?* false)

(defn cannot [reason]
  (throw (ex-info reason {:cannot true})))

(defn utf8 ^bytes [^String s] (.getBytes s StandardCharsets/UTF_8))
(defn hex->text [^String digits]
  (try
    (str (.decode (.newDecoder StandardCharsets/UTF_8) (ByteBuffer/wrap (.parseHex hex digits))))
    (catch CharacterCodingException _
      (cannot "xitdb-clj has no type for binary data."))))
(defn text->hex [s] (.formatHex hex (utf8 s)))
(defn ->key [digits]
  (cond-> (hex->text digits) *clojure-mode?* keyword))

(defn scalar [^String token]
  (let [body (subs token 1)]
    (if (= token "nil")
      nil
      (case (first token)
        \i (parse-long body)
        \u (cannot "xitdb-clj stores every integer as a signed one.")
        \f (Double/longBitsToDouble (HexFormat/fromHexDigitsToLong body))
        \b (hex->text body)
        \r (apply str (take (parse-long body) (cycle "abcdefghijklmnopqrstuvwxyz")))
        \t (let [[tag content] (str/split body #":" -1)]
             (if (= tag (text->hex "bl"))
               (= content (text->hex "#t"))
               (cannot "xitdb-clj only writes the format tags of its own types.")))))))

(defn parse
  "Returns the value at the start of `source` and the text after it."
  [^String source]
  (let [end   (or (first (keep-indexed (fn [i c] (when (#{\[ \{ \, \] \} \=} c) i)) source))
                  (count source))
        token (subs source 0 end)]
    (if-not (#{\[ \{} (get source end))
      [token (subs source end)]
      (let [kind (str token (get source end))
            set? (str/includes? kind "#")
            map? (and (not set?) (str/ends-with? kind "{"))]
        (loop [rest-of (subs source (inc end)) items []]
          (let [c (first rest-of)]
            (cond
              (#{\] \}} c)
              [{:kind kind :items items} (subs rest-of 1)]
              (= \, c)
              (recur (subs rest-of 1) items)
              map?
              (let [[k more]  (parse rest-of)
                    [v more'] (parse (subs more 1))]
                (recur more' (conj items [k v])))
              :else
              (let [[v more] (parse rest-of)]
                (recur more (conj items v))))))))))

(defn native
  "The Clojure value that a parsed one stands for."
  [node]
  (if (string? node)
    (scalar node)
    (let [{:keys [kind items]} node
          entries #(for [[k v] items] [(->key k) (native v)])]
      (when (and (str/starts-with? kind "c") (not *clojure-mode?*))
        (cannot "xitdb-clj doesn’t create counted collections in files that it shares with other languages."))
      (case kind
        "["           (mapv native items)
        "l["          (apply list (map native items))
        ("{" "c{")    (into {} (entries))
        "o{"          (into (sorted-map) (entries))
        ("#{" "c#{")  (into #{} (map native) items)
        "o#{"         (into (sorted-set) (map native) items)))))
(defn value [source] (native (first (parse source))))

(defn path [text]
  (vec (for [part (remove empty? (str/split text #"/"))]
         (if (str/starts-with? part "k") (->key (subs part 1)) (parse-long part)))))
(defn update-at [root path f & args]
  (if (empty? path) (apply f root args) (apply update-in root path f args)))

(defn change [root line]
  (let [[op at a] (str/split line #" ")
        at (path at)]
    (case op
      "put"    (let [v (value a)] (update-at root at (constantly v)))
      "add"    (update-at root at
                          (fn [coll]
                            (when (instance? XITDBWriteLinkedArrayList coll)
                              (cannot "xitdb-clj adds to a list at the front, and has no functions to insert into, slice or join one."))
                            (conj coll (value a))))
      "drop"   (update-at root at disj (value a))
      "remove" (update-at root (pop at) dissoc (peek at))
      ;; Without freeze!, both keys would keep changing together until the commit.
      "copy"   (assoc-in root (path a) (xdb/freeze! (get-in root at)))
      (cannot "xitdb-clj has no functions to insert into, slice or join lists."))))

(declare read-value)
(def listed "!found only by listing")
(defn message [^Throwable e]
  (str/trim (str/replace (str (.getSimpleName (class e)) " " (ex-message e)) #"[^\w .:’'-]" " ")))
(defn key-hex [k] (text->hex (if (keyword? k) (subs (str k) 1) (str k))))

(defn read-collection [v]
  (let [found? (fn [k] (not= ::none (get v k ::none)))
        parts  (cond
                 (map? v) (mapv (fn [[k _]]
                                  (str (key-hex k) "=" (if (found? k) (read-value (get v k)) listed)))
                                v)
                 (set? v) (mapv #(if (contains? v %) (read-value %) listed) v)
                 :else    (let [items (mapv read-value v)]
                            (reduce (fn [items i]
                                      (cond-> items
                                        (not= (read-value (nth v i)) (items i)) (assoc i listed)))
                                    items
                                    (range 0 (count items) 7))))
        kind   (cond
                 (instance? XITDBLinkedArrayList v) "l["
                 (and (map? v) (sorted? v))         "o{"
                 (map? v)                           "m{"
                 (and (set? v) (sorted? v))         "o#{"
                 (set? v)                           "m#{"
                 :else                              "[")]
    (if (= (count v) (count parts))
      (str kind (str/join "," parts) (if (str/ends-with? kind "[") "]" "}"))
      (str "!count says " (count v)))))

(defn read-value [v]
  (try
    (cond
      (nil? v)     "nil"
      (integer? v) (str "n" v)
      (double? v)  (str "f" (.toHexDigits hex (Double/doubleToRawLongBits v)))
      (boolean? v) (str "t" (text->hex "bl") ":" (text->hex (if v "#t" "#f")))
      (string? v)  (let [content (utf8 v)]
                     (if (> (count content) 64)
                       (str "h" (count content) ":"
                            (.formatHex hex (.digest (MessageDigest/getInstance "SHA-1") content)))
                       (str "b" (.formatHex hex content))))
      (coll? v)    (read-collection v)
      :else        (str "!an unknown type " (.getSimpleName (class v))))
    (catch Exception e
      (str "!" (message e)))))

(defn open [file mode]
  (if (or (.exists (java.io.File. ^String file)) (= mode "clojure"))
    (xdb/xit-db file)
    (xdb/xit-db file {:mode :compat})))

(defn run [[opening & lines]]
  (let [[_ file mode] (str/split opening #" ")]
    (with-open [^java.io.Closeable db (open file mode)]
      (binding [*clojure-mode?* (= :clojure (xdb/db-mode db))]
        (loop [lines lines output ""]
          (if-let [line (first lines)]
            (let [[op a] (str/split line #" ")]
              (case op
                "dump"    (recur (rest lines)
                                 (str/join "|" (for [n (range (count db))]
                                                 (read-value (xdb/deref-at db n)))))
                "compact" (do (.close ^java.io.Closeable (xdb/compact db a))
                              (recur (rest lines) output))
                "undo"    (do (reset! db (xdb/deref-at db (parse-long a)))
                              (recur (rest lines) output))
                "begin"   (let [[changes [_ & more]] (split-with #(not= "commit" %) (rest lines))]
                            (swap! db #(reduce change % changes))
                            (recur more output))))
            output))))))

(defn root-cause [^Throwable e]
  (if-let [cause (ex-cause e)] (recur cause) e))

(let [out *out*]
  (loop [job [] [line & more] (line-seq (java.io.BufferedReader. *in*))]
    (when line
      (if (not= line "end")
        (recur (conj job line) more)
        (let [result (try
                       (str "ok\t" (run (rest job)))
                       (catch Throwable e
                         (let [cause (root-cause e)]
                           (if (:cannot (ex-data cause))
                             (str "cannot\t" (ex-message cause))
                             (str "error\t" (message cause))))))]
          (.write out (str (second (str/split (first job) #" ")) "\t" result "\n"))
          (.flush out)
          (recur [] more))))))
(shutdown-agents)
