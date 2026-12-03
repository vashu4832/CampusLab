# Sessions and attendance

Faculty schedule multiple sessions against a published assignment. Its subject determines eligibility. All endpoints use the authenticated institution prefix documented for the academic API.

| Method and route | Behavior |
| --- | --- |
| GET /sessions | List eligible sessions and the caller's own attendance |
| POST /sessions | Schedule assignmentId with startsAt and endsAt in UTC |
| POST /sessions/{id}/state | Transition using state and the last known revision |
| POST /sessions/{id}/join | Mark the authenticated student present in an eligible live session |
| GET /sessions/{id}/roster | Return enrolled learners and attendance history to authorized faculty |
| POST /sessions/{id}/attendance | Record faculty marking or correction using memberId, status and reason |
| GET /session-notices | Return the latest 50 permitted notices for the current membership |

Sessions progress from SCHEDULED to READY to LIVE. A live session can pause, resume or complete. Completion is terminal. Starting or resuming requires the scheduled time window. Joining twice preserves the first mark, including a faculty correction. Attendance changes record the new and previous marks, actor, source, time and reason.

Scheduling and state changes write notifications in the same transaction. The API emits a Socket.IO invalidation after commit. The connection uses the access cookie on /api/live, checks the browser origin and tenant membership, and rechecks the session and subject grant before sending an update. Clients request their records from REST on connection and invalidation. Polling every 15 seconds supports disconnected clients. Live fan-out currently serves a single API instance.
