# Recover a failed refresh

1. Read the dataset's protected status endpoint. Compare the latest attempt, cursor, failure code and active generation. The published reader continues to serve the active version during an upstream or staging failure.
2. For a transient failure, respect upstream retry timing and replay the same job ID. Confirm advancement to the next checkpoint. A still-pending job can also be requeued by the next enabled cron after its lease and resend interval.
3. For `quality` or `shape` failures, inspect the publisher's schema, licence, dates and counts through the reviewed source tooling. After a revision or configuration change, start a new full job. A conflicting or corrupted immutable checkpoint also needs a new full job.
4. If a queue exhausts its retry allowance, check the `ingestion-dead-letter` event and job status. Keep the active release until a new candidate passes verification. If the active artefact is damaged, use the rollback procedure.

The local D1/R2 drill simulates a failed second partition, replay from a verified checkpoint and a corrupted candidate. The active generation is created only after verification. Test restoration of the D1 audit history and both R2 buckets in the intended staging account before relying on its recovery objectives.
