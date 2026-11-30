SELECT table_name, column_name, is_nullable, column_default
FROM information_schema.columns
WHERE table_name IN ('dim_concurso_cph', 'dim_concurso_ceetps')
  AND is_nullable = 'NO'
ORDER BY table_name, ordinal_position;
