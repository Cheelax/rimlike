# Depuis la racine, avec les exécutables release déjà construits.
$ErrorActionPreference = 'Stop'
$env:CARNET_DIR = 'target/reprise'
New-Item -ItemType Directory $env:CARNET_DIR | Out-Null
target/release/rimlike-sim.exe carnet | Set-Content -Encoding ascii target/reprise/parties.csv
if ($LASTEXITCODE) { throw "carnet $LASTEXITCODE" }
$nine = (Get-ChildItem target/reprise/reserve-*-1-*.bin).FullName
$files = (Get-ChildItem target/reprise/reserve-*.bin).FullName
if ($nine.Count -ne 9 -or $files.Count -ne 10) { throw 'Sources inattendues' }
target/release/examples/seuil.exe @nine | Set-Content -Encoding ascii target/reprise/choix.csv
if ($LASTEXITCODE) { throw "seuil $LASTEXITCODE" }
target/release/examples/pierre.exe @files | Set-Content -Encoding ascii target/reprise/trace.csv
if ($LASTEXITCODE) { throw "pierre $LASTEXITCODE" }
target/release/examples/reprise.exe @files | Set-Content -Encoding ascii target/reprise/pose.csv
if ($LASTEXITCODE) { throw "reprise $LASTEXITCODE" }
$reference = 'docs/benchmarks/recits'
$parties = Import-Csv target/reprise/parties.csv
$before = Import-Csv "$reference/pierre-seuil/parties.csv"
if (Compare-Object $before $parties -Property biome,k,seed,pages,hash) { throw 'Campagnes divergentes' }
if (Compare-Object (Get-Content "$reference/seuil/choix.csv") (Get-Content target/reprise/choix.csv)) { throw 'Choix divergents' }
$parties | Group-Object biome,k | ForEach-Object {
    $pages = @($_.Group | ForEach-Object { $_.pages.Split('-') })
    $count = @($pages | Where-Object { $_ -eq '32' }).Count
    Write-Output "$($_.Name) $count/$($pages.Count)"
}
Get-Content target/reprise/pose.csv
