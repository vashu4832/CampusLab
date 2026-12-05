param([switch]$TestDatabase)
$ErrorActionPreference = 'Stop'
$database = if ($TestDatabase) { 'campuslab_phase1_test' } else { 'campuslab' }
foreach ($port in 14000,15173) {
    $status = Invoke-RestMethod "http://127.0.0.1:$port/api/ready" -TimeoutSec 10
    [pscustomobject]@{ port = $port; status = $status.status } | ConvertTo-Json -Compress
}
$sql = @'
SELECT json_build_object(
 'database',current_database(),
 'connections',(SELECT count(*) FROM pg_stat_activity WHERE datname=current_database()),
 'grading_by_state',(SELECT json_object_agg(state,n) FROM (SELECT state,count(*) n FROM "EvaluationRun" GROUP BY state) s),
 'workspaces_by_state',(SELECT json_object_agg(state,n) FROM (SELECT state,count(*) n FROM "Workspace" WHERE "cleanedAt" IS NULL GROUP BY state) s),
 'uploads_by_state',(SELECT json_object_agg(state,n) FROM (SELECT state,count(*) n FROM "Artifact" GROUP BY state) s),
 'notifications_due',(SELECT count(*) FROM "Notification" WHERE "deliverAt" <= now() AND "readAt" IS NULL),
 'oldest_queued_grading_seconds',(SELECT extract(epoch FROM now()-min("createdAt"))::int FROM "EvaluationRun" WHERE state='QUEUED')
);
'@
$sql | docker compose -p campuslab-desktop exec -T postgres psql -XAt -v ON_ERROR_STOP=1 -U campuslab -d $database
if ($LASTEXITCODE) { throw 'PostgreSQL metrics unavailable' }
docker compose -p campuslab-desktop exec -T redis redis-cli PING
if ($LASTEXITCODE) { throw 'Redis unavailable' }
docker compose -p campuslab-desktop exec -T scanner clamdscan --version
if ($LASTEXITCODE) { throw 'ClamAV unavailable' }
$containers = docker ps --filter 'label=com.docker.compose.project=campuslab-desktop' --format '{{.ID}}'
if ($LASTEXITCODE -or !$containers) { throw 'Desktop containers unavailable' }
docker stats --no-stream --format '{{.Name}} {{.CPUPerc}} {{.MemUsage}}' @containers
if ($LASTEXITCODE) { throw 'Container metrics unavailable' }
