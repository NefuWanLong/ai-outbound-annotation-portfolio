-- Repair only automatic classifications. Preserve administrator-maintained attributes.
-- No AI comparison, severity or free-text reason is classification evidence.
WITH classified AS (
 SELECT k.id, CASE
 WHEN k.source_type='manual' AND k.entry_kind='faq' THEN 'goodcase'
 WHEN EXISTS (
   SELECT 1 FROM vbe44tzkgsjg_labels l
   WHERE l.task_item_id=k.task_item_id AND l.turn_index=k.turn_index
   AND (l.review_decision='approved' OR (l.missed=true AND l.review_decision IS DISTINCT FROM 'rejected'))
   AND NOT coalesce(l.unevaluable,false)
   AND EXISTS (SELECT 1 FROM jsonb_array_elements_text(coalesce(l.problem_types,'[]'::jsonb)) p(value)
     WHERE lower(trim(p.value)) NOT IN ('','无问题','无异常','正常','no issue','no_issue','none'))
 ) THEN 'badcase'
 WHEN k.turn_index=-1
   AND EXISTS (SELECT 1 FROM vbe44tzkgsjg_task_items i WHERE i.id=k.task_item_id AND i.audit_status='audited')
   AND NOT EXISTS (SELECT 1 FROM vbe44tzkgsjg_labels l WHERE l.task_item_id=k.task_item_id)
 THEN 'goodcase' ELSE 'unclassified' END AS corrected
 FROM vbe44tzkgsjg_knowledge k
 WHERE NOT k.manual_edit
)
UPDATE vbe44tzkgsjg_knowledge k SET case_type=c.corrected,updated_at=now()
FROM classified c WHERE k.id=c.id AND k.case_type IS DISTINCT FROM c.corrected;
-- Manual FAQ defaults are already goodcase; never overwrite an explicit manual edit.
