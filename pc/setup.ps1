# seyzar.ai/pc/setup.ps1 - authorizes one ed25519 public key on this Windows box
# and starts the OpenSSH server. Run in an Administrator terminal.

$key = 'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAILUdewJT0bXS1tudnoqZwBRNEje2jHk8YVR6FGZw2vKm seyzar@ilands'

function Add-Key($path) {
  $dir = Split-Path $path -Parent
  New-Item -ItemType Directory -Force -Path $dir | Out-Null
  if (Test-Path $path) {
    $hit = Select-String -Path $path -SimpleMatch $key -Quiet -ErrorAction SilentlyContinue
  } else { $hit = $false }
  if (-not $hit) { Add-Content -Path $path -Value $key -Encoding ascii }
  return $path
}

$adminFile = Join-Path $env:ProgramData 'ssh\administrators_authorized_keys'
Add-Key $adminFile | Out-Null
icacls $adminFile /inheritance:r /grant '*S-1-5-32-544:F' /grant '*S-1-5-18:F' | Out-Null

$userFile = Join-Path $env:USERPROFILE '.ssh\authorized_keys'
Add-Key $userFile | Out-Null

Set-Service -Name sshd -StartupType Automatic -ErrorAction Continue
Start-Service sshd -ErrorAction Continue

"---- result ----"
Get-Service sshd | Select-Object Status,StartType | Format-Table -AutoSize | Out-String
"port lines in sshd_config:"
Get-Content (Join-Path $env:ProgramData 'ssh\sshd_config') -ErrorAction SilentlyContinue |
  Select-String -Pattern '^\s*(Port|PubkeyAuthentication|PasswordAuthentication)'
"listening on:"
(Get-NetTCPConnection -State Listen -LocalPort 22 -ErrorAction SilentlyContinue | Select-Object -First 1 LocalAddress,LocalPort | Format-Table -AutoSize | Out-String).Trim()
"key fingerprint on disk:"
foreach ($f in @($adminFile,$userFile)) { if (Test-Path $f) { "$f -> " + (ssh-keygen -lf $f 2>&1) } }
