-- Run with psql variables: user_id, source_file_sha256, normalized_file_sha256, source_file_name, expected_row_count.
\set ON_ERROR_STOP on

INSERT INTO bank_statement_import_batches (
    user_id,
    source_file_sha256,
    source_file_name,
    expected_row_count
)
VALUES (
    :'user_id'::uuid,
    :'source_file_sha256',
    :'normalized_file_sha256',
    :'source_file_name',
    :'expected_row_count'::integer
)
ON CONFLICT DO NOTHING;

-- Reusing a source hash returns the original batch. Later scripts reject
-- batches that have already been imported or rolled back.
SELECT id::text AS batch_id, status, expected_row_count
FROM bank_statement_import_batches
WHERE user_id = :'user_id'::uuid
  AND source_file_sha256 = :'source_file_sha256'
  AND normalized_file_sha256 = :'normalized_file_sha256'
  AND status <> 'ROLLED_BACK'
ORDER BY created_at DESC
LIMIT 1
\gset

\echo 'Bank statement batch:' :batch_id
\echo 'Current status:' :status
\echo 'Expected source rows:' :expected_row_count
