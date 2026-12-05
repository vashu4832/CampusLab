# File inspection and evidence integrity

MinIO holds staging and evidence objects in a private bucket. The client receives a short-lived signed form for a generated staging key. File names are display metadata. The API normalizes display names, rejects path separators, and checks membership, deadline, quota and attempts before signing. Every new intent uses application/octet-stream and permits up to 10 MiB. A member can reserve up to 30 uploads per minute in an institution. The server checks stored size at finalization.

SCANNING is a durable PostgreSQL work record. The artifact worker reconciles these records with BullMQ and retries after queue or scanner outages. It bounds the stream by the reserved byte count, checks its length and sends the same bytes to ClamAV over INSTREAM. A failed inspection prevents submission. A positive malware result sets QUARANTINED. A scanner transport failure leaves the artifact pending inspection. No submitted file is executed.

Clean bytes are stored under an evidence key derived from the artifact UUID and SHA-256. Reusing a valid upload form can change only the staging object. Downloads refer to the stored digest and use an attachment disposition. Published versions, assignments, submission receipts and their evidence links reject updates and deletes in PostgreSQL.

The worker removes terminal staging objects after form expiry and a grace period. Removing a draft clean artifact schedules its evidence object for deletion. Submitted artifacts cannot be removed through the draft endpoint. ClamAV listens on loopback port 13310 for Desktop development. Keep the database, scanner, queue and object store on private networks in deployment.
