;; show
(require '[xitdb.db :as xdb])

(with-open [db (xdb/xit-db "zoo.db")]
  ;; every entry in the history is a version you made
  (doseq [n (range (count db))]
    (let [moment (xdb/deref-at db n)]
      (println (get moment "change")
               (count (get moment "blocks"))))))
;; end
