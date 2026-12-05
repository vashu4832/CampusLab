param([string]$ReportDirectory = '.turbo/release-image-scan')
$ErrorActionPreference = 'Stop'
$scanner = 'aquasec/trivy@sha256:bcc376de8d77cfe086a917230e818dc9f8528e3c852f7b1aff648949b6258d1c'
$report = (New-Item -ItemType Directory -Path $ReportDirectory -Force).FullName
$cache = (New-Item -ItemType Directory -Path (Join-Path $report 'cache') -Force).FullName
docker run --rm -v "${cache}:/cache" $scanner image --cache-dir /cache --no-progress --download-db-only
if ($LASTEXITCODE) { throw 'Failed to update vulnerability database' }
$blocked = $false
foreach ($tag in @('postgres:16-alpine','redis:7-alpine','campuslab-desktop-artifact-storage','campuslab-desktop-scanner','campuslab-desktop-gateway:1','campuslab-desktop-theia:1')) {
    if ($tag -eq 'campuslab-desktop-theia:1') {
        docker run --rm -v "${cache}:/cache" $scanner image --cache-dir /cache --no-progress --download-java-db-only --timeout 1h
        if ($LASTEXITCODE) {
            docker run --rm -v "${cache}:/cache" $scanner image --cache-dir /cache --no-progress --download-java-db-only --java-db-repository ghcr.io/aquasecurity/trivy-java-db:1 --timeout 1h
        }
        if ($LASTEXITCODE) { throw 'Failed to update Java vulnerability metadata' }
    }
    $id = docker image inspect --format '{{.Id}}' $tag
    if ($LASTEXITCODE) { throw "Missing image $tag" }
    $archive = [guid]::NewGuid().ToString() + '.tar'
    $archivePath = Join-Path $report $archive
    $name = $tag.Replace(':','-')+'.json'
    try {
        docker image save -o $archivePath $id
        if ($LASTEXITCODE) { throw "Export failed for $tag" }
        docker run --rm -v "${report}:/report" $scanner image --cache-dir /report/cache --skip-db-update --no-progress --scanners vuln --input "/report/$archive" --format json --output "/report/$name" --timeout 1h
        if ($LASTEXITCODE) { throw "Incomplete image scan for $tag" }
        $result = Get-Content -Raw (Join-Path $report $name) | ConvertFrom-Json
        $findings = @($result.Results | ForEach-Object {$_.Vulnerabilities} | Where-Object {$_})
        $critical = @($findings | Where-Object Severity -eq 'CRITICAL').Count
        $high = @($findings | Where-Object Severity -eq 'HIGH').Count
        [pscustomobject]@{tag=$tag; id=$id; critical=$critical; high=$high; report=$name} | ConvertTo-Json -Compress
        if ($critical -or $high) { $blocked = $true }
    } finally {
        if (Test-Path -LiteralPath $archivePath) { Remove-Item -LiteralPath $archivePath }
    }
}
if ($blocked) { throw 'Release blocked by critical or high image findings' }
