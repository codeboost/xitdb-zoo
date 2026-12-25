(require '[xitdb.db :as xdb])

(def db (xdb/xit-db :memory))
(reset! db {:animals {:gecko {:name "Gus" :eats ["crickets" "mango"]}
                      :macaw {:name "Rio" :eats ["walnuts"]}}
            :names (sorted-map "Gus" :gecko "Rio" :macaw)})

(def eats
  ;; show read
  (get-in @db [:animals :gecko :eats])
  ;; end
  )
(run! println eats)

;; show change
(swap! db (fn [zoo]
            (-> zoo
                (assoc-in [:animals :rhino] {:name "Otis"})
                ;; the index: names in order, each with its animal
                (assoc-in [:names "Otis"] :rhino))))
;; end

(doseq [[animal-name kind] (:names @db)]
  (println animal-name (name kind)))
