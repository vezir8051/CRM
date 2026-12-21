-- OR wertet nicht garantiert kurz aus: '*' darf nie als uuid gecastet werden
CREATE OR REPLACE FUNCTION app_branch_ok(b uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT CASE coalesce(current_setting('app.branch_ids', true), '')
    WHEN '*' THEN true
    WHEN '' THEN false
    ELSE b = ANY (string_to_array(current_setting('app.branch_ids', true), ',')::uuid[])
  END
$$;
