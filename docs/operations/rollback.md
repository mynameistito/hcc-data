# Roll back a release

Use the protected status endpoint to record the current generation. Select a previous version from the D1 `ingestion_history` audit and verify it still meets the current source approval. Send `POST /v1/sources/<dataset>/rollback` with `X-HCC-Admin: 1` and a JSON body containing `version` and the current `generation`.

The Worker checks the retained object and checksum, validates its rows under the current approval, then advances the generation to the chosen version. A concurrent pointer change returns a conflict. Re-read status before issuing any new mutation. Verify activated version and row counts using the published reader and each authorised channel. If the page or API caches derived results, expire pointer or status entries while retaining immutable versioned bytes.

The local drill publishes a corrected snapshot, rolls back to the verified prior release and rejects a delayed attempt to re-promote the stale candidate.
