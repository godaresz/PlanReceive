# ส่ง ReceivingPlan_latest.csv ขึ้นเว็บ Manual Receive (GitHub)
# มาโคร Excel เรียกไฟล์นี้เองหลังดาวน์โหลดทุกรอบ
# ครั้งแรก: ดับเบิลคลิก setup-token.bat   ทดสอบ: ดับเบิลคลิก publish-now.bat
param(
    [string]$Csv = '',
    [string]$Api = 'https://api.github.com/repos/godaresz/PlanReceive',
    [string]$Branch = 'main',
    [switch]$SetToken
)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
try { [Console]::OutputEncoding = [Text.Encoding]::UTF8 } catch {}
[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
try { [Net.WebRequest]::DefaultWebProxy.Credentials = [Net.CredentialCache]::DefaultNetworkCredentials } catch {}
$Inv = [Globalization.CultureInfo]::InvariantCulture      # ปี ค.ศ. เสมอ แม้ Windows ตั้งเป็น พ.ศ.
$LogFile = Join-Path $PSScriptRoot 'publish.log'
$TokenFile = Join-Path $PSScriptRoot 'token.dat'
if (-not $Csv) {                                          # ไม่ได้ระบุ: ข้างสคริปต์นี้ก่อน แล้วค่อยหาที่มาโครบันทึก
    $Csv = Join-Path $PSScriptRoot 'ReceivingPlan_latest.csv'
    if (-not (Test-Path -LiteralPath $Csv)) {
        $Csv = [IO.Path]::Combine([Environment]::GetFolderPath('Desktop'), 'Auto Data', 'ReceivingPlan', 'ReceivingPlan_latest.csv')
    }
}

function Log([string]$msg) {
    $line = (Get-Date).ToString('yyyy-MM-dd HH:mm:ss', $Inv) + '  ' + $msg
    Write-Host $line
    try {
        Add-Content -LiteralPath $LogFile -Value $line -Encoding UTF8
        $all = @(Get-Content -LiteralPath $LogFile -Encoding UTF8)
        if ($all.Count -gt 1000) { $all | Select-Object -Last 700 | Set-Content -LiteralPath $LogFile -Encoding UTF8 }
    } catch {}
}

if ($SetToken) {
    Write-Host 'วาง GitHub token (Fine-grained, เฉพาะ repo PlanReceive, Contents: Read and write) แล้วกด Enter'
    $sec = Read-Host -AsSecureString 'Token'
    if ($sec.Length -lt 20) { Write-Host 'token สั้นเกินไป ยกเลิก'; exit 1 }
    [IO.File]::WriteAllText($TokenFile, ($sec | ConvertFrom-SecureString), [Text.Encoding]::ASCII)
    Write-Host 'บันทึก token แล้ว ใช้ได้เฉพาะ Windows user นี้บนเครื่องนี้'
    exit 0
}

function Get-Token {
    if (-not (Test-Path -LiteralPath $TokenFile)) { throw 'ยังไม่ได้ตั้ง token ดับเบิลคลิก setup-token.bat ก่อน' }
    try { $sec = ConvertTo-SecureString -String ([IO.File]::ReadAllText($TokenFile).Trim()) }
    catch { throw 'อ่าน token ไม่ได้ (ตั้งจากเครื่องหรือ user อื่น) ดับเบิลคลิก setup-token.bat ใหม่' }
    return (New-Object Net.NetworkCredential('', $sec)).Password
}

function Read-Csv {
    if (-not (Test-Path -LiteralPath $Csv)) { throw "ไม่พบไฟล์ $Csv" }
    $fs = [IO.File]::Open($Csv, 'Open', 'Read', 'ReadWrite')
    try { $ms = New-Object IO.MemoryStream; $fs.CopyTo($ms); $bytes = $ms.ToArray() } finally { $fs.Dispose() }
    if ($bytes.Length -gt 5MB) { throw 'ไฟล์ใหญ่เกิน 5 MB ตรวจช่วง Due Date ในมาโคร' }
    try { $text = (New-Object Text.UTF8Encoding($false, $true)).GetString($bytes) }
    catch { $text = [Text.Encoding]::GetEncoding(874).GetString($bytes) }       # ภาษาไทยแบบ Windows
    $head = ($text -split "`n", 2)[0]
    if ($head -notmatch 'Order_No' -or $head -notmatch 'Due_Date') { throw 'ไฟล์ไม่ใช่ CSV ของ ReceivingPlan ไม่ส่งขึ้นเว็บ' }
    return $text
}

function Invoke-GH([string]$Method, [string]$Url, $Body) {
    $p = @{ Method = $Method; Uri = $Url; UseBasicParsing = $true; TimeoutSec = 60; Headers = @{
        Authorization = "Bearer $script:Token"; Accept = 'application/vnd.github+json'
        'X-GitHub-Api-Version' = '2022-11-28'; 'User-Agent' = 'planreceive-publish' } }
    if ($Body) { $p.Body = [Text.Encoding]::UTF8.GetBytes(($Body | ConvertTo-Json -Compress)); $p.ContentType = 'application/json' }
    return Invoke-RestMethod @p
}

try {
    $script:Token = Get-Token
    $text = Read-Csv
    $at = (Get-Item -LiteralPath $Csv).LastWriteTimeUtc.ToString('yyyy-MM-ddTHH:mm:ssZ', $Inv)
    $json = @{ at = $at; csv = $text } | ConvertTo-Json -Compress
    $content = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($json))
    $url = "$Api/contents/site/data/latest.json"
    for ($try = 1; ; $try++) {
        try {
            $sha = $null
            try { $sha = (Invoke-GH GET "$($url)?ref=$Branch").sha }
            catch { if ([int]$_.Exception.Response.StatusCode -ne 404) { throw } }
            $body = @{ message = "data: ReceivingPlan $at"; content = $content; branch = $Branch }
            if ($sha) { $body.sha = $sha }
            Invoke-GH PUT $url $body | Out-Null
            break
        } catch {
            $code = 0; try { $code = [int]$_.Exception.Response.StatusCode } catch {}
            if ($code -eq 401) { throw 'token ผิดหรือหมดอายุ สร้างใหม่แล้วดับเบิลคลิก setup-token.bat' }
            if ($code -eq 403 -or $code -eq 404) { throw "GitHub ปฏิเสธ ($code) token ต้องมีสิทธิ์ Contents: Read and write ของ repo PlanReceive" }
            if ($try -ge 3) { throw }
            Start-Sleep -Seconds (3 * $try)
        }
    }
    $n = @($text -split "`n" | Where-Object { $_.Trim() }).Count - 1
    Log "OK ส่งขึ้นเว็บแล้ว $n แถว"
} catch { Log "ERROR $($_.Exception.Message)"; exit 1 }
