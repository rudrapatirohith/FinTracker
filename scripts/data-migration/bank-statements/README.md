# One-time bank statement import

This package is for a controlled, operator-run import of the three statement
datasets supplied for FinTracker. It is not a recurring bank integration and
does not add an import API or UI. Future automated ingestion/classification
belongs in the Python AI service workstream.

## Safety boundary

- Never commit the normalized CSV, raw statements, database dumps, credentials,
  account numbers, or transaction descriptions to Git.
- Keep the normalized CSV in this directory locally; it is ignored by Git.
- Never run the import against production until the complete row-level
  reconciliation and classification preview has been reviewed and explicitly
  approved by the account owner.
- Do not import a credit-card payment from the checking account as a second
  expense. Preserve each account-side payment as a staging-only `EXCLUDE` row;
  the underlying credit-card purchases are the spending events.
- Preserve every statement row in staging. An `EXCLUDE` row is still retained
  for reconciliation and audit.
- A `REVIEW` row blocks approval. Never invent a date, purpose, or category.
- Identical-looking transactions are not duplicates by themselves. The source
  occurrence number is part of the row identity.

## Source layout

Create the local directories before preparing the private CSV:

```powershell
New-Item -ItemType Directory -Force scripts/data-migration/bank-statements/source
New-Item -ItemType Directory -Force scripts/data-migration/bank-statements/reports
```

The local-only file `source/normalized-transactions.csv` must have these
columns, in this order:

```csv
account_code,source_row_number,source_row_key,statement_section,raw_date_text,transaction_date,raw_description,raw_source_line,debit_amount,credit_amount,currency,disposition,transaction_type,category,classification_reason
```

Allowed account codes:

- `BOFA_DEBIT`
- `BOFA_CREDIT`
- `CHASE_CREDIT`

Allowed dispositions:

- `IMPORT`: a classified financial event to be inserted into the existing `income` or `monthly_expenses` table.
- `EXCLUDE`: a statement row retained for reconciliation but not counted as
  income or spending (for example, a non-transaction statement line).
- `REVIEW`: unresolved. Any remaining review row blocks approval/import.

Allowed import types are `EXPENSE`, `INCOME`, and `REFUND`. Expenses and refunds become `monthly_expenses`; income becomes `income`. Refunds come from the statement's credit column, stay positive in storage with `expense_kind=REFUND`, and reporting subtracts them from outflow. Card settlements remain staged as `EXCLUDE` rows, so they reconcile without becoming income or spending. Amount columns are unsigned magnitudes; exactly one of debit or
credit must be greater than zero. Refunds remain `REFUND`, not income.
All dates must be actual transaction dates, not statement-cycle labels. The supplied statements record USD amounts; the import leaves exchange_rate and inr_equivalent unset rather than inventing historical FX. USD source amounts remain exact; INR conversion remains unavailable for these rows until a verified historical rate is attached.

The row number must be a stable, one-based sequence across the entire account
file (not reset at each statement section). The row key must be stable and
unique per user. For this one-time file it is formed from the account code and
the source occurrence number, for example
`BOFA_DEBIT:000001`. Do not deduplicate based only on merchant/date/amount.

## Execution sequence

1. Create a production backup and verify it can be restored to a separate
   database. Do not overwrite the live database with a dump.
2. Confirm the target FinTracker user's UUID from an authenticated session.
   Do not put the UUID or other personal identifiers in this repository.
3. Generate the normalized CSV locally from the supplied source file.
4. Reconcile each account's row count, debit total, credit total, and net
   amount against the source file's own section summaries.
5. Load rows into `bank_statement_import_rows` with a new batch record.
6. Run the validation queries and export/review the complete row-level preview.
7. Resolve every `REVIEW` row. Confirm the special outgoing $780 Zelle payment
   on 2025-08-13 is classified as Rent. Confirm card settlements remain staging-only EXCLUDE rows; refunds are canonical monthly-expense adjustments, not income.
8. Mark the batch `APPROVED` only after the owner reviews the preview.
9. Run the transactional import script once. It must reject a batch that is
   not approved, has unresolved rows, has count mismatches, or has already
   been imported.
10. Verify the inserted income and expense records against the staging rows and the batch
    reconciliation. Keep the backup until production UI verification passes.

## Operator command sequence

From the repository root, connect to the intended database with `psql` and
supply the authenticated FinTracker user's UUID, the SHA-256 of the original
source file, the normalized CSV, a non-sensitive source filename, and the
independently verified full source row count:

On Windows PowerShell, calculate both hashes and normalize them to lowercase
(the staging table validates lowercase hexadecimal SHA-256 values):

```powershell
$sourceHash = (Get-FileHash .\scripts\data-migration\bank-statements\source\bank-statements-source.txt -Algorithm SHA256).Hash.ToLowerInvariant()
$normalizedHash = (Get-FileHash .\scripts\data-migration\bank-statements\source\normalized-transactions.csv -Algorithm SHA256).Hash.ToLowerInvariant()
```

```powershell
psql "$env:DATABASE_URL" -v user_id="<authenticated-user-uuid>" -v source_file_sha256="<source-file-sha256>" -v normalized_file_sha256="<normalized-csv-sha256>" -v source_file_name="bank-statements-source.txt" -v expected_row_count="<verified-count>"
```

Inside that same `psql` session, run:

```sql
\i scripts/data-migration/bank-statements/sql/00_create_batch.sql
\i scripts/data-migration/bank-statements/sql/01_load_rows.sql
\i scripts/data-migration/bank-statements/sql/02_validate.sql
\i scripts/data-migration/bank-statements/sql/02_export_preview.sql
```

The `01_load_rows.sql` file currently expects the local CSV at the path shown
in its `\copy` command. Change that path to the exact local file location;
do not commit the CSV. Open the generated local CSV in the reports directory and review every staged row before
running the approval and import scripts:

```sql
\i scripts/data-migration/bank-statements/sql/03_approve_batch.sql
\i scripts/data-migration/bank-statements/sql/04_import_approved_batch.sql
```

The approval script refuses a count mismatch or any unresolved `REVIEW` row.
The import script locks the batch and commits the inserted rows and status
change atomically. To reverse a successfully imported batch, run
`05_rollback_import.sql` with the same `batch_id` in a new session.

## Important limitations

This package intentionally does not contain the private transaction CSV.
The import is not authorized to proceed merely because staging tables exist.
The exact source-row count and totals must be recalculated from the complete
normalized file; historical summary figures are provisional until independently
reconciled. No production write is performed by these scripts automatically.
