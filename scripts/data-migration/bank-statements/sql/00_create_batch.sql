-- Run with psql variables: user_id, source_file_sha256, normalized_file_sha256, source_file_name, expected_row_count.
\set ON_ERROR_STOP on

INSERT INTO bank_statement_import_batches (
    user_id,
    source_file_sha256,
    normalized_file_sha256,
    source_file_name,
    expected_row_count
)
VALUES (
    :'user_id'::uuid,
    LOWER(:'source_file_sha256'),
    LOWER(:'normalized_file_sha256'),
    :'source_file_name',
    :'expected_row_count'::integer
)
ON CONFLICT DO NOTHING;

-- Reusing the same source and normalized hashes returns the active/imported
-- batch. A rolled-back batch is excluded so a corrected retry can be created.
SELECT id::text AS batch_id, status, expected_row_count
FROM bank_statement_import_batches
WHERE user_id = :'user_id'::uuid
  AND source_file_sha256 = LOWER(:'source_file_sha256')
  AND normalized_file_sha256 = LOWER(:'normalized_file_sha256')
  AND status <> 'ROLLED_BACK'
ORDER BY created_at DESC
LIMIT 1
\gset

SELECT CASE WHEN expected_row_count = :'expected_row_count'::integer THEN 'true' ELSE 'false' END AS expected_count_matches
FROM bank_statement_import_batches
WHERE id = :'batch_id'::uuid
\gset

\if :expected_count_matches
\else
    \echo 'ERROR: The existing batch has a different expected row count.'
    \quit 1
\endif

\echo 'Bank statement batch:' :batch_id
\echo 'Current status:' :status
\echo 'Expected source rows:' :expected_row_count
