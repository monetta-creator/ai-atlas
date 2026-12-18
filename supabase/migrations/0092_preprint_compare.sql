-- 0092_preprint_compare.sql: the two numbers a Preprint item compares, when
-- it compares two (72% against 15%), drawn as a pair of bars in the email and
-- on the Research page. Null = the item makes no such comparison. Shape:
-- {"a":{"label":"Required","value":72},"b":{"label":"Optional","value":15}}.
-- The Daily Edition keeps the same shape inside its narrative JSON.
alter table preprint_items add column compare jsonb;
