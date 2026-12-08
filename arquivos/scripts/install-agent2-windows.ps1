<#
  Instala/configura Zabbix Agent 2 (7.0) no Windows apontando para o proxy do cliente.
  Uso (PowerShell como administrador):
    powershell -ExecutionPolicy Bypass -File .\install-agent2-windows.ps1 -ProxyIp 10.20.0.5 -Cliente CLIENTEA
  Opcional: -Versao 7.0.21  -MsiPath \\srv\netlogon\zabbix\zabbix_agent2-7.0.21-windows-amd64-openssl.msi
#>
param(
  [Parameter(Mandatory)] [string] $ProxyIp,
  [Parameter(Mandatory)] [string] $Cliente,
  [string] $Versao = "7.0.21",   # confira a última 7.0.x em zabbix.com/download_agents
  [string] $MsiPath
)
$ErrorActionPreference = "Stop"

$ClienteUp  = $Cliente.ToUpper()
$ClienteLow = $Cliente.ToLower()
$HostName   = "$ClienteUp-$($env:COMPUTERNAME.ToUpper())"
$Conf       = "C:\Program Files\Zabbix Agent 2\zabbix_agent2.conf"
$Service    = "Zabbix Agent 2"

if (-not (Get-Service $Service -ErrorAction SilentlyContinue)) {
  if (-not $MsiPath) {
    $Msi     = "zabbix_agent2-$Versao-windows-amd64-openssl.msi"
    $MsiPath = Join-Path $env:TEMP $Msi
    # Server 2016/2019 vem com TLS 1.0 no PowerShell 5.1; Server Core não tem o motor do IE
    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
    Invoke-WebRequest "https://cdn.zabbix.com/zabbix/binaries/stable/7.0/$Versao/$Msi" -OutFile $MsiPath -UseBasicParsing
  }
  $Log  = Join-Path $env:TEMP "zabbix_agent2_install.log"
  $MsiArgs = "/i `"$MsiPath`" /qn /l*v `"$Log`" SERVER=$ProxyIp SERVERACTIVE=$ProxyIp HOSTNAME=$HostName ENABLEPATH=1"
  $p = Start-Process msiexec.exe -ArgumentList $MsiArgs -Wait -PassThru
  if ($p.ExitCode -ne 0) { throw "msiexec falhou (código $($p.ExitCode)). Veja $Log" }
}

# Garante parâmetros (instalação nova ou existente)
$lines = Get-Content $Conf | Where-Object { $_ -notmatch '^(Server|ServerActive|Hostname|HostMetadata)=' }
$lines += "Server=$ProxyIp"
$lines += "ServerActive=$ProxyIp"
$lines += "Hostname=$HostName"
$lines += "HostMetadata=windows;$ClienteLow"
Set-Content -Path $Conf -Value $lines -Encoding ASCII

if (-not (Get-NetFirewallRule -DisplayName "Zabbix Agent 2" -ErrorAction SilentlyContinue)) {
  New-NetFirewallRule -DisplayName "Zabbix Agent 2" -Direction Inbound -Protocol TCP `
    -LocalPort 10050 -RemoteAddress $ProxyIp -Action Allow | Out-Null
}

Set-Service $Service -StartupType Automatic
Restart-Service $Service

Write-Output "OK: Hostname=$HostName  Proxy=$ProxyIp  Metadata=windows;$ClienteLow"
