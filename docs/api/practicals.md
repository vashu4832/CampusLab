# Practical assignments and evidence

All routes below are relative to /api/institutions/{institutionId} and use the Phase 1 cookie and CSRF contract. A faculty member needs a teaching assignment for the practical's subject. A student needs enrollment in that subject. Each subject belongs to a specific section or batch.

| Route                                          | Operation                                                                              |
| ---------------------------------------------- | -------------------------------------------------------------------------------------- |
| GET or POST /drafts                            | List or create subject-scoped faculty drafts                                           |
| PATCH /drafts/{id}                             | Update the draft using its current revision                                            |
| POST /drafts/{id}/publish                      | Publish the supplied revision and assign it to that subject with a future UTC deadline |
| GET /practicals                                | List assigned versions visible to the current membership                               |
| GET or POST /practicals/{id}/uploads           | List personal draft artifacts or request a signed upload form                          |
| POST /practicals/{id}/uploads/{file}/finalize  | Check the staged object and persist the scan request                                   |
| DELETE /practicals/{id}/uploads/{file}         | Remove personal draft evidence                                                         |
| GET or POST /practicals/{id}/attempts          | Read permitted receipts or submit clean personal artifacts                             |
| POST /practicals/{id}/evidence/{file}/download | Issue a 60-second attachment URL for authorized, submitted evidence                    |

A draft requires title, instructions, subjectId, maxAttempts and configuration. FILE_UPLOAD requires a files policy. BROWSER_WORKSPACE requires a runtime. HYBRID requires both. Publishing snapshots the configuration, instructions and title. Edits increment the draft revision. Existing assignments keep their original version. Browser execution requires the Phase 4 workspace provider.

All extensions and extensionless files are accepted. Client MIME hints are discarded. A signed POST fixes the bucket, object key, content type and byte count. Upload the returned form fields and file to postURL, then call finalize. An intent expires after five minutes or at the assignment deadline, whichever comes first. The browser can poll uploads for scan results. A student submits artifactIds with a UUID requestId; retrying a committed request returns its receipt.

The initial file policy caps an attempt at eight files, 10 MiB per file and 64 MiB total. Faculty configure attachment count and aggregate bytes. Historical format lists and individual byte settings are ignored for new intents. File-only submissions accept at least one clean artifact. Each revision has its own deadline and attempt allowance. A faculty reviewer can download evidence only from submitted attempts in their teaching scope.
