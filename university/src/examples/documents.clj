;; setup
(require '[xitdb.db :as xdb])
;; end
(require '[clojure.string :as str])

(def ends (atom []))
(defn start! []
  (reset! ends [])
  ;; setup
  (def db (xdb/xit-db :memory)) ;; @0 root
  ;; end
  (xdb/db-history (.-rwdb db)))

(defn capture! [lesson & results]
  (let [memory (-> db .-rwdb .-core .-memory)
        bytes (.toByteArray memory)
        size (alength bytes)]
    (when (not= size (peek @ends))
      (swap! ends conj size))
    (when lesson
      (apply println lesson (.formatHex (java.util.HexFormat/of) bytes)
             (str/join "," @ends) results))))

;; lesson 2
(start!)
(capture! 2)
;; block
(reset! db {:fruits ["apple" "pear" "grape"]
            :people [{:name "Alice" :age 25}
                     {:name "Bob" :age 42}]}) ;; @1-13
;; end
(capture! 2)
;; block
(def saved @db) ;; @14 v1
(capture! 2) ;; hide
(def total (count (:people saved))) ;; @15
;; end
(capture! 2 (str "count=" total))

;; lesson 3
(capture! 3)
;; block
(def doc @db) ;; @1 v1
(capture! 3) ;; hide
(def fruits (:fruits doc)) ;; @2 v1.fruits
(capture! 3) ;; hide
(def fruit (first fruits)) ;; @3
;; end
(capture! 3 (str "first=" fruit))
;; block
(def people (:people doc)) ;; @4 v1.people
(capture! 3 (str "first=" fruit)) ;; hide
(def bob (nth people 1)) ;; @5 v1.people.1
(capture! 3 (str "first=" fruit)) ;; hide
(def person-name (get-in doc [:people 1 :name])) ;; @6
;; end
(capture! 3 (str "first=" fruit) (str "name=" person-name))

;; lesson 4
(capture! 4)
;; block
(swap! db update-in [:people 0 :age] inc) ;; @1-5
;; end
(capture! 4)
;; block
(def before (get-in (xdb/deref-at db 0) [:people 0 :age])) ;; @6
(capture! 4 (str "before=" before)) ;; hide
(def after (get-in @db [:people 0 :age])) ;; @7
;; end
(capture! 4 (str "before=" before) (str "after=" after))

;; Keep the birthday history for the restore lesson.
(def birthday-db db)
(def birthday-ends @ends)

;; lesson 5
(start!)
(capture! nil)
;; setup
(reset! db {})
;; end
(capture! 5)
;; block
(swap! db
  (fn [doc]
    (let [m (assoc doc :big ["Paris" "London"])]
      (-> m
          (assoc :cities (:big m))
          (update :cities conj "Rome" "Oslo"))))) ;; @1-10
;; end
(capture! 5)
;; block
(def original (count (:big @db))) ;; @11
(capture! 5 (str "big=" original)) ;; hide
(def shared (count (:cities @db))) ;; @12
;; end
(capture! 5 (str "big=" original) (str "cities=" shared))
;; block
(swap! db
  (fn [doc]
    (let [m (assoc doc :big ["Paris" "London"])]
      (-> m
          (assoc :cities (xdb/freeze! (:big m)))
          (update :cities conj "Rome" "Oslo"))))) ;; @13-23
;; end
(capture! 5)
;; block
(def frozen (count (:big @db))) ;; @24
(capture! 5 (str "big=" frozen)) ;; hide
(def separate (count (:cities @db))) ;; @25
;; end
(capture! 5 (str "big=" frozen) (str "cities=" separate))
(.close db)

;; lesson 6
(def db birthday-db)
(reset! ends birthday-ends)
(capture! 6)
;; block
(def saved (xdb/deref-at db 0)) ;; @1 v1
(capture! 6) ;; hide
(def latest (get-in @db [:people 0 :age])) ;; @2
;; end
(capture! 6 (str "latest=" latest))
;; block
(reset! db saved) ;; @3
(capture! 6 (str "latest=" latest)) ;; hide
(def restored (get-in @db [:people 0 :age])) ;; @4
;; end
(capture! 6 (str "latest=" latest) (str "restored=" restored))
;; block
(def birthday-age (get-in (xdb/deref-at db 1) [:people 0 :age])) ;; @5
(capture! 6 (str "latest=" latest) (str "restored=" restored) (str "birthday=" birthday-age)) ;; hide
(def versions (count db)) ;; @6
;; end
(capture! 6 (str "latest=" latest) (str "restored=" restored)
          (str "birthday=" birthday-age) (str "versions=" versions))
(def seed (xdb/materialize saved))
(.close db)

;; lesson 7
(start!)
(capture! nil)
(reset! db seed)
(capture! 7)
;; block
(def status
  (try
    (swap! db
      (fn [doc]
        (let [edited (assoc-in doc [:people 0 :age] -1)]
          (when (neg? (get-in edited [:people 0 :age]))
            (throw (ex-info "Invalid age" {})))
          edited)))
    (catch clojure.lang.ExceptionInfo _ "rejected"))) ;; @1-2
;; end
(capture! 7 (str "status=" status))
;; block
(def age (get-in @db [:people 0 :age])) ;; @3
(capture! 7 (str "status=" status) (str "age=" age)) ;; hide
(def versions (count db)) ;; @4
;; end
(capture! 7 (str "status=" status) (str "age=" age) (str "versions=" versions))
;; block
(swap! db assoc-in [:people 0 :age] 26) ;; @5
(capture! 7 (str "versions=" (count db))) ;; hide
(def corrected (get-in @db [:people 0 :age])) ;; @6
;; end
(capture! 7 (str "versions=" (count db)) (str "age=" corrected))
(.close db)
