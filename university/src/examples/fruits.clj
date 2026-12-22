;; setup
(require '[xitdb.db :as xdb])

(def db (xdb/xit-db :memory)) ;; @0 root
;; end

(require 'clojure.string)

;; Materialize the lazy history list for the viewer's empty starting frame.
(xdb/db-history (.-rwdb db))
(def ends (atom []))
(defn checkpoint! [& results]
  (let [memory (-> db .-rwdb .-core .-memory)
        bytes (.toByteArray memory)
        size (alength bytes)]
    (when (not= size (peek @ends))
      (swap! ends conj size))
    (apply println (.formatHex (java.util.HexFormat/of) bytes)
           (clojure.string/join "," @ends) results)))

(checkpoint!)

;; block
(def fruits (reset! db ["apple" "pear" "grape"])) ;; @1-5 v1
;; end
(checkpoint!)

;; block
(def food (swap! db conj "eggs" "rice")) ;; @6-10 v2
;; end
(checkpoint!)

;; block
(def original (xdb/deref-at db 0)) ;; @11 v1
(checkpoint!) ;; hide
(def before (count original)) ;; @12
(checkpoint! (str "before=" before)) ;; hide
(def current @db) ;; @13 v2
(checkpoint! (str "before=" before)) ;; hide
(def after (count current)) ;; @14
;; end
(checkpoint! (str "before=" before) (str "after=" after))
(.close db)
