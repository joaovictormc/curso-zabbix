---
modulo: 13
titulo: "SNMP: equipamentos de rede, testes, itens e traps"
status: a-fazer
tempo_estimado: 75
nivel: intermediário
pre_requisitos: ["[[06-zabbix-proxy-clientes]]"]
tags: [zabbix, curso/modulo, tema/snmp]
aliases: ["Módulo 13", "SNMP: equipamentos de rede, testes, itens e traps"]
---
# 13 — SNMP: equipamentos de rede, testes, itens e traps

> [!info] Módulo 13 · ⏱ ~75 min · Nível intermediário
> **Pré-requisitos:** [[06-zabbix-proxy-clientes]]
> **Progresso:** altere `status` nas propriedades (a-fazer → em-andamento → concluido). Painel: [[Progresso.base|📊 Progresso]]

Switches, firewalls, roteadores, APs, impressoras e nobreaks não aceitam agent. O Zabbix consulta esses equipamentos por SNMP. Visão rápida de templates por tipo: [[08-monitoramento-pratico|módulo 08]]. Aqui: o passo a passo completo.

## 1. Como funciona com proxy

```
Switch 10.20.0.1 ◀── UDP 161 (polling) ── PRX-CLIENTEA 10.20.0.5 ──▶ Server empresa
                 ──▶ UDP 162 (trap) ───▶
```

- Quem consulta o equipamento é **quem monitora o host**: o proxy do cliente (ou o server, para equipamentos da LAN da empresa).
- O equipamento precisa **permitir o IP do proxy** na ACL SNMP. Esse é o erro mais comum.
- Todo teste (`snmpwalk`) se faz **a partir do proxy**, não do seu notebook.

> [!important] O que é obrigatório e o que é opcional
> **No proxy, para a coleta (polling): nada a fazer.** O `zabbix_proxy` já coleta SNMP, e o `install-proxy.sh` já instala o pacote `snmp` para os testes. O UFW não precisa de regra nova, porque a consulta **sai** do proxy para a UDP 161 do equipamento.
>
> | Seção | Obrigatória? | Onde |
> |---|---|---|
> | §4 Habilitar no equipamento, com ACL para o IP do proxy | **Sim** | Equipamento |
> | §5 Testar com `snmpget` | **Sim** | Proxy |
> | §6 Credenciais em macros | **Sim** (boa prática) | Frontend |
> | §7 Interface SNMP + template + *Monitorado por* | **Sim** | Frontend |
> | §3 MIBs (`snmp-mibs-downloader`) | Não. Só deixa os nomes legíveis nos testes | Proxy |
> | §8 Itens próprios por OID | Não. Só quando o template não cobre | Frontend |
> | §9 Traps | Não. Só para eventos instantâneos; exige `snmptrapd` e UFW 162 no proxy | Proxy |

## 2. v2c ou v3?

| | SNMPv2c | **SNMPv3** |
|---|---|---|
| Autenticação | Community em texto puro | Usuário + senha (SHA) |
| Criptografia | Nenhuma | AES |
| Suporte | Praticamente tudo | Equipamentos gerenciáveis atuais |
| Uso no curso | Impressoras, nobreaks, equipamentos antigos | Switches, firewalls, roteadores |

Regras para v2c: community própria (nunca `public`), **somente leitura**, ACL restrita ao IP do proxy.

## 3. Ferramentas no proxy

```bash
sudo apt install -y snmp snmp-mibs-downloader
# Ativa a tradução de nomes (IF-MIB::ifDescr em vez de números)
sudo sed -i 's/^mibs :/# mibs :/' /etc/snmp/snmp.conf
```

> [!tip] Dica
> `snmp-mibs-downloader` está no repositório *multiverse*. Se não achar: `sudo add-apt-repository multiverse && sudo apt update`.

## 4. Habilitar SNMP nos equipamentos

Exemplos com proxy `10.20.0.5`. Troque usuário, senhas e community.

> [!tip] Senhas SNMPv3
> Mínimo de **8 caracteres**. Use só letras e números, porque alguns equipamentos recusam símbolos na CLI. Para gerar: `openssl rand -hex 8`. Guarde no cofre de senhas e nas macros secretas (§6), **nunca** na nota do Obsidian.

### MikroTik (RouterOS 7)

A community padrão (`public`) não pode ser apagada. Por isso ela é **transformada** no usuário v3 do Zabbix, aceito só a partir do proxy:

```
/snmp print
/snmp community print detail

/snmp community set [find default=yes] name=zabbix addresses=10.20.0.5/32 \
    read-access=yes write-access=no security=private \
    authentication-protocol=SHA1 authentication-password=SenhaAuth123 \
    encryption-protocol=AES encryption-password=SenhaPriv123

/snmp set enabled=yes contact="TI CLIENTEA" location="Rack principal"
```

Se a chain `input` do firewall termina em `drop`, libere a 161 para o proxy no topo das regras:

```
/ip firewall filter add chain=input protocol=udp dst-port=161 src-address=10.20.0.5 \
    action=accept comment="SNMP Zabbix proxy" place-before=0
```

**Pela interface gráfica (WinBox ou WebFig)**

1. Menu **IP → SNMP**. A janela *SNMP Settings* abre.
2. Clique em **Communities** e dê duplo clique na community `public` (a padrão). Preencha:

   | Campo | Valor |
   |---|---|
   | Name | `zabbix` |
   | Addresses | `10.20.0.5/32` |
   | Security | `private` |
   | Read Access / Write Access | ☑ / ☐ |
   | Authentication Protocol / Password | `SHA1` / `SenhaAuth123` |
   | Encryption Protocol / Password | `AES` / `SenhaPriv123` |

   Clique em **OK**.
3. De volta à janela *SNMP Settings*: marque **Enabled** e preencha **Contact Info** e **Location**. Clique em **Apply** → **OK**.
4. Firewall, se a chain `input` termina em `drop`: **IP → Firewall → Filter Rules → +**.
   - Aba *General*: Chain `input`, Src. Address `10.20.0.5`, Protocol `udp`, Dst. Port `161`.
   - Aba *Action*: `accept`. Comment: `SNMP Zabbix proxy`.
   - Clique em **OK** e **arraste a regra para o topo** da lista, acima do `drop`.

Teste e template:
- **Teste:** `snmpget -v3 -l authPriv -u zabbix -a SHA -A 'SenhaAuth123' -x AES -X 'SenhaPriv123' 10.20.0.1 SNMPv2-MIB::sysName.0`
- **Template:** filtre `Mikrotik` e escolha o modelo (hAP, RB, CCR, CRS…). Se o modelo não tiver template próprio, use `Network Generic Device by SNMP`.

### Switches HPE / Aruba

Primeiro descubra o sistema do switch, porque cada família tem uma CLI diferente:

| `show version` / `display version` mostra | Família | Modelos comuns |
|---|---|---|
| `WC.16.x`, `YA.16.x`, `KB.16.x`, `RA.16.x` | **ArubaOS-Switch** (antigo ProCurve) | 2530, 2540, 2930F/M, 3810, 5400R |
| `ArubaOS-CX` / `AOS-CX`, versão `10.x` | **AOS-CX** | 6000, 6100, 6200, 6300, 8xxx |
| `Comware Software` | **Comware** | 1950, 5130, 5140, 5510, FlexNetwork |
| Só interface web | **Web-managed** | OfficeConnect 1820/1920S, Instant On 1930/1960 |

**ArubaOS-Switch**

```
configure terminal
snmp-server contact "TI CLIENTEA" location "Rack principal"
snmpv3 enable
snmpv3 user zabbix auth sha SenhaAuth123 priv aes SenhaPriv123
snmpv3 group operatorauth user zabbix sec-model ver3
no snmp-server community public
write memory
```

- **Pergunta do `snmpv3 enable`:** ele pergunta se deve criar um usuário inicial. Responda `n`.
- **`operatorauth`:** é o grupo **somente leitura**.
- **Restrição por IP:** o comando `ip authorized-managers` restringe **todo** o acesso de gerência (SSH, web e SNMP). Só use se o IP da sua estação de gerência também estiver na lista, ou você perde o acesso.

> [!note] Menus da interface web
> Os nomes de menu abaixo são os mais comuns e mudam entre versões de firmware. Se não achar, use a busca da interface (quando houver) ou procure "SNMP" em *Management*, *System*, *Device* ou *Network*. Os **campos** a preencher são sempre os mesmos.

**Pela interface web (ArubaOS-Switch 16.x)**

1. Acesse `https://IP_DO_SWITCH` → menu **Management → SNMP**. Em firmwares antigos: *System → SNMP*.
2. **Geral:** preencha *Contact* e *Location* e ative o **SNMPv3**. Se oferecer a opção, deixe v1/v2c ativos só se algum sistema antigo ainda usar.
3. **SNMPv3 Users → Add:**

   | Campo | Valor |
   |---|---|
   | User name | `zabbix` |
   | Authentication | `SHA` / `SenhaAuth123` |
   | Privacy | `AES` / `SenhaPriv123` |
   | Group | `operatorauth` (somente leitura) |

4. **Communities:** apague ou desative a `public`.
5. **Salve a configuração** (ícone de disquete ou *Save configuration*). Sem isso, a mudança se perde no próximo reboot.

**AOS-CX**

```
configure terminal
snmp-server vrf default
snmp-server system-contact "TI CLIENTEA"
snmp-server system-location "Rack principal"
snmpv3 user zabbix auth sha auth-pass plaintext SenhaAuth123 priv aes priv-pass plaintext SenhaPriv123
write memory
```

`snmp-server vrf` precisa ser a VRF por onde o proxy chega: `default` pelas portas de dados, `mgmt` pela porta de gerência. Nos 6100, que não têm porta de gerência, use `default`.

**Pela interface web (AOS-CX 10.x)**

1. Acesse `https://IP_DO_SWITCH` → menu **System → SNMP**. Em algumas versões: *Configuration → Management → SNMP*.
2. **Agent / Settings:** ative o SNMP na **VRF** por onde o proxy chega (`default` ou `mgmt`). Preencha *System contact* e *System location*.
3. **SNMPv3 Users → Add:** usuário `zabbix`, autenticação `SHA` / `SenhaAuth123`, privacidade `AES` / `SenhaPriv123`.
4. **Communities:** apague a `public`, se existir.
5. Salve: **Save** / *Copy running-config to startup-config*.

> [!warning] Web do AOS-CX
> Em algumas versões a interface web não tem a tela de usuários v3, ou não mostra a seleção de VRF. Nesse caso use a CLI acima. Ela é a forma garantida.

**Comware** (`system-view`)

```
acl basic 2000
 rule permit source 10.20.0.5 0
 quit
snmp-agent
snmp-agent sys-info version v3
snmp-agent sys-info contact TI-CLIENTEA
snmp-agent sys-info location Rack-principal
snmp-agent mib-view included ZBXVIEW iso
snmp-agent group v3 ZBXGRP privacy read-view ZBXVIEW acl 2000
snmp-agent usm-user v3 zabbix ZBXGRP simple authentication-mode sha SenhaAuth123 privacy-mode aes128 SenhaPriv123 acl 2000
save force
```

- **Comware 5 (modelos antigos):** troque `acl basic 2000` por `acl number 2000`.
- **`sys-info version v3`:** desliga o v1/v2c. Se precisar deles, use `v2c v3`.

**Pela interface web (Comware: 1950, 5130, 5140…)**

No Comware o v3 é montado em quatro partes, sempre nesta ordem: **ACL → View → Group → User**.

1. Acesse `https://IP_DO_SWITCH` → menu **Device → SNMP**. Em algumas versões: *Network → SNMP*. Ative o SNMP (**Enable**) e escolha a versão **v3**, ou *v2c + v3*. Preencha *Contact* e *Location*.
2. **ACL:** em *QoS/Security → ACL*, crie a ACL **básica** `2000` com a regra *permit*, origem `10.20.0.5`, wildcard `0.0.0.0`.
3. **View:** volte em SNMP, aba **View → Add**. Nome `ZBXVIEW`, regra *Included*, subtree `iso` (ou `1`).
4. **Group → Add:** nome `ZBXGRP`, nível de segurança **Auth/Priv** (privacy), *Read view* `ZBXVIEW`, ACL `2000`.
5. **User → Add:**

   | Campo | Valor |
   |---|---|
   | User name | `zabbix` |
   | Group | `ZBXGRP` |
   | Authentication mode / password | `SHA` / `SenhaAuth123` |
   | Privacy mode / password | `AES128` / `SenhaPriv123` |
   | ACL | `2000` |

6. **Community:** se aparecer a `public`, apague.
7. Salve: ícone **Save** no topo da página.

**Web-managed (OfficeConnect 1820/1920S, Instant On 1930/1960)**

1. Acesse `https://IP_DO_SWITCH` e procure **SNMP** no menu: *System*, *Management* ou *Network*, conforme o modelo.
2. Ative o SNMP e preencha *Contact* e *Location*.
3. Se o modelo aceitar **v3**: crie o usuário `zabbix` com autenticação **SHA** e privacidade **AES**, acesso **somente leitura**.
4. Se o modelo só aceitar **v1/v2c**: crie uma community própria, **Read-only**. Se houver campo de *Allowed hosts* / *Manager IP*, coloque `10.20.0.5`. Apague a `public`.
5. Salve (*Apply* e depois *Save configuration*, quando houver as duas opções).

Os Instant On geralmente só mostram a opção de SNMP em **gerenciamento local (web)**. Pelo app ou pela nuvem, a opção pode não existir. Para mudar o modo, é preciso fazer o reset do switch para gerenciamento local, o que apaga a configuração. Planeje antes de mexer.

**Template:** filtre `HP`, `HPE`, `Aruba` e `Comware` na lista de templates e escolha o da família. Se nenhum servir, use `Network Generic Device by SNMP`, que já descobre as interfaces.

### UniFi (AP U7 Pro e outros) com controladora UniFi Network

Aqui a configuração é **só pela interface gráfica**: o AP adotado não aceita configuração local. O SNMP é configurado **na controladora** e enviado para todos os equipamentos adotados do site. Mas quem responde à consulta é **cada AP**, no IP dele, e não a controladora.

1. UniFi Network → **Settings → System → Advanced → SNMP Monitoring**. Nas versões antigas da controladora: *Settings → Services → SNMP*.
2. Ative a **Version 1/2C** com uma community própria e/ou a **Version 3** com usuário e senha. Aplique.
3. Em **UniFi Devices**, aguarde o AP passar por *Provisioning* e voltar a *Online*. Anote o IP do AP.
4. Teste do proxy, no IP do **AP**:

```bash
snmpget -v2c -c MinhaCommunity 10.20.0.30 SNMPv2-MIB::sysName.0
snmpget -v3 -l authPriv -u zabbix -a SHA -A 'SenhaV3' -x AES -X 'SenhaV3' 10.20.0.30 SNMPv2-MIB::sysName.0
```

A controladora tem um campo de senha só para o v3. Teste usando a mesma senha nas duas posições (`-A` e `-X`). Se o v3 der `Authentication failure` ou `Decryption error`, use o v2c.

- **Sem ACL de origem:** o UniFi não permite restringir o SNMP por IP. Deixe os APs numa VLAN de gerência e use community forte.
- **O que o SNMP do AP entrega:** uptime, interfaces e tráfego por rádio/SSID. Quantidade de clientes e saúde do site vêm da API da controladora, não do SNMP do AP.
- **Template do AP:** `Network Generic Device by SNMP` + `ICMP Ping`. **Não** use `Ubiquiti AirOS by SNMP`, que é da linha airMAX, não da UniFi.
- **Controladora Linux:** monitore com agent2 + `Linux by Zabbix agent active`, mais um item `systemd.unit.info["unifi.service"]` para saber se o serviço caiu.

### TrueNAS SCALE

Configuração **só pela interface web**. Não edite os arquivos do `snmpd` pelo shell, porque o TrueNAS os regrava.

1. **System → Services** (no 24.04: *System Settings → Services*) → **SNMP** → ✏️ (Configurar):

   | Campo | Valor |
   |---|---|
   | Location / Contact | `Rack principal` / `TI CLIENTEA` |
   | Community | Community própria e forte, nunca `public` |
   | SNMP v3 Support | ☑ |
   | Username | `zabbix` |
   | Authentication Type | `SHA` |
   | Password | `SenhaAuth123` |
   | Privacy Protocol | `AES` |
   | Privacy Passphrase | `SenhaPriv123` |

2. Salve e ative **Running** e **Start Automatically** na linha do SNMP.
3. Teste do proxy:

```bash
snmpget -v3 -l authPriv -u zabbix -a SHA -A 'SenhaAuth123' -x AES -X 'SenhaPriv123' 10.20.0.40 SNMPv2-MIB::sysName.0
snmpwalk -v3 -l authPriv -u zabbix -a SHA -A 'SenhaAuth123' -x AES -X 'SenhaPriv123' 10.20.0.40 1.3.6.1.4.1.50536 | head
```

O segundo comando lê a árvore TRUENAS-MIB, com dados de pools e discos. Se retornar valores, o template consegue ler pools e discos.

- **Sem ACL de origem:** o TrueNAS não permite restringir o SNMP por IP. Prefira o v3.
- **Template:** filtre `TrueNAS`. Use o `TrueNAS SCALE by SNMP`, se existir na sua versão. O `TrueNAS CORE by SNMP` funciona em parte no SCALE: alguns itens de pool e disco podem ficar *Não suportado*.
- **Não instale o agent no TrueNAS.** Ele é um appliance, com o `apt` bloqueado, e as atualizações apagam o que for instalado por fora.

**Cisco IOS**

```
ip access-list standard ACL-ZABBIX
 permit 10.20.0.5
snmp-server view ZBXVIEW iso included
snmp-server group ZBXGRP v3 priv read ZBXVIEW access ACL-ZABBIX
snmp-server user zabbix ZBXGRP v3 auth sha SenhaAuth123 priv aes 128 SenhaPriv123
```

**pfSense**: *Services → SNMP* → habilitar, *Read Community String*, *Bind Interfaces* = LAN. Só v2c — restrinja a 161 ao IP do proxy em *Firewall → Rules → LAN*.

**OPNsense**: plugin `os-net-snmp` → *Services → Net-SNMP* → aba *Users* para v3.

**Omada e outros com controladora**: a opção fica na controladora, não no equipamento, igual ao UniFi.

**Impressoras e nobreaks**: interface web do equipamento → *Rede → SNMP*. Normalmente só v1/v2c; defina community própria e, se houver, a lista de IPs permitidos.

**Windows Server**: o serviço SNMP está obsoleto. Use o agent ([[05-zabbix-agent2|módulo 05]]).

## 5. Testar a partir do proxy

```bash
# v2c — nome do equipamento
snmpget -v2c -c MinhaCommunity 10.20.0.1 SNMPv2-MIB::sysName.0

# v3 authPriv
snmpget -v3 -l authPriv -u zabbix -a SHA -A 'SenhaAuth123' -x AES -X 'SenhaPriv123' \
  10.20.0.1 SNMPv2-MIB::sysName.0

# Lista interfaces (bulk, mais rápido)
snmpbulkwalk -v2c -c MinhaCommunity 10.20.0.1 IF-MIB::ifName
```

| Resultado | Causa | Correção |
|---|---|---|
| `Timeout: No Response` | ACL sem o IP do proxy, community/usuário errado, UDP 161 bloqueada | ACL no equipamento; firewall entre proxy e equipamento |
| `Unknown user name` | Usuário v3 não existe | Confira o nome no equipamento |
| `Authentication failure` / `wrong digest` | Senha ou protocolo de auth diferente (SHA × SHA256) | Iguale protocolo e senha |
| `Decryption error` | Senha ou protocolo de priv diferente (AES × DES) | Iguale protocolo e senha |
| `No Such Object available on this agent` | OID não existe nesse modelo | Normal; o template ignora |

Só cadastre no Zabbix depois que o `snmpget` responder.

## 6. Credenciais em macros

Não digite community/senhas direto em cada host. Defina no template de macros do cliente ([[07-organizacao-multicliente|módulo 07]], seção 2) ou no host, como **Texto secreto**:

| Macro | Exemplo |
|---|---|
| `{$SNMP_COMMUNITY}` | `MinhaCommunity` |
| `{$SNMPV3_USER}` | `zabbix` |
| `{$SNMPV3_AUTHPASS}` | `SenhaAuth123` |
| `{$SNMPV3_PRIVPASS}` | `SenhaPriv123` |

Troca de senha no cliente = altera a macro em um lugar.

## 7. Interface SNMP no host

**Coleta de dados → Hosts → host → Interfaces → Adicionar → SNMP**

| Campo | v2c | v3 |
|---|---|---|
| Endereço IP / Porta | `10.20.0.1` / `161` | igual |
| Versão SNMP | SNMPv2 | SNMPv3 |
| Community | `{$SNMP_COMMUNITY}` | — |
| Nome do contexto | — | vazio (salvo exigência do equipamento) |
| Nome de segurança | — | `{$SNMPV3_USER}` |
| Nível de segurança | — | `authPriv` |
| Protocolo de autenticação / senha | — | `SHA1` (ou o configurado) / `{$SNMPV3_AUTHPASS}` |
| Protocolo de privacidade / senha | — | `AES128` / `{$SNMPV3_PRIVPASS}` |
| Max. repetition count | `10` | `10` |
| Usar requisições combinadas | ☑ | ☑ |

*Usar requisições combinadas* = vários OIDs por pacote (bulk). Equipamento antigo retornando erro ou valores faltando: desmarque.

*Monitorado por*: o proxy do cliente. Templates por tipo: tabela do [[08-monitoramento-pratico|módulo 08]], seção 3.

## 8. Itens próprios por OID

**Valor único** — item tipo *Agente SNMP*:

| Campo | Exemplo |
|---|---|
| Chave | `sw.uptime` (livre) |
| OID | `get[1.3.6.1.2.1.1.3.0]` (sysUpTime) |
| Tipo de informação | Numérico (unsigned) |
| Pré-processamento | Multiplicador `0.01` (centésimos → segundos) |

**Tabela inteira com uma consulta** (`walk[]`, recomendado no 7.0):

1. Item mestre: tipo *Agente SNMP*, chave `if.walk`, OID `walk[1.3.6.1.2.1.2.2.1.2,1.3.6.1.2.1.2.2.1.8]` (ifDescr + ifOperStatus), tipo *Texto*, histórico `0` (não guarda).
2. Regra de descoberta tipo *Item dependente* do `if.walk`, pré-processamento **SNMP walk to JSON**: `{#IFDESCR}` → `1.3.6.1.2.1.2.2.1.2`.
3. Protótipo de item *dependente*, pré-processamento **SNMP walk value** com OID `1.3.6.1.2.1.2.2.1.8.{#SNMPINDEX}`.

Um pacote bulk traz todas as interfaces; os itens dependentes só recortam. É assim que os templates oficiais do 7.0 funcionam — copie um deles como base em vez de começar do zero.

## 9. SNMP traps no proxy

Use quando precisar do evento **na hora** (link down, porta do switch caiu, nobreak em bateria). Polling de 1 min resolve a maioria dos casos.

```
Switch ──trap UDP 162──▶ snmptrapd (proxy) ──▶ arquivo ──▶ zabbix_proxy (SNMP trapper) ──▶ item snmptrap[]
```

**9.1 Pacotes e script receptor (no proxy)**

```bash
sudo apt install -y snmptrapd libsnmp-perl
sudo wget -O /usr/local/bin/zabbix_trap_receiver.pl \
  "https://git.zabbix.com/projects/ZBX/repos/zabbix/raw/misc/snmptrap/zabbix_trap_receiver.pl?at=refs%2Fheads%2Frelease%2F7.0"
sudo chmod 755 /usr/local/bin/zabbix_trap_receiver.pl
sudo mkdir -p /var/log/snmptrap
sudo sed -i "s|^\$SNMPTrapperFile = .*|\$SNMPTrapperFile = '/var/log/snmptrap/snmptrap.log';|" \
  /usr/local/bin/zabbix_trap_receiver.pl
grep '^\$SNMPTrapperFile' /usr/local/bin/zabbix_trap_receiver.pl
```

**9.2 `/etc/snmp/snmptrapd.conf`**

```
authCommunity log,execute,net TrapCommunity
perl do "/usr/local/bin/zabbix_trap_receiver.pl";
```

```bash
sudo systemctl enable --now snmptrapd
sudo systemctl restart snmptrapd
sudo ufw allow from 10.20.0.0/24 to any port 162 proto udp comment 'SNMP traps'
```

**9.3 Proxy** — `/etc/zabbix/zabbix_proxy.conf`:

```
StartSNMPTrapper=1
SNMPTrapperFile=/var/log/snmptrap/snmptrap.log
```

```bash
sudo systemctl restart zabbix-proxy
```

**9.4 Rotação do arquivo** — `/etc/logrotate.d/zabbix-snmptrap`:

```
/var/log/snmptrap/snmptrap.log {
    weekly
    rotate 4
    compress
    missingok
    notifempty
    create 0644 root root
}
```

**9.5 Equipamento**: destino de trap = IP do proxy, porta 162, community `TrapCommunity`, v2c.

**9.6 Itens no host** (o host precisa ter interface SNMP com o **mesmo IP de origem** da trap):

| Item | Tipo | Chave | Tipo de informação |
|---|---|---|---|
| Link down | SNMP trap | `snmptrap["linkDown"]` | Log |
| Qualquer trap não capturada | SNMP trap | `snmptrap.fallback` | Log |

Trigger exemplo: `find(/CLIENTEA-SW01/snmptrap["linkDown"],,"like","linkDown")=1` com *Fechamento manual* ou recuperação por `nodata(...,5m)=1`.

**Teste** a partir do próprio proxy:

```bash
snmptrap -v2c -c TrapCommunity 127.0.0.1 '' IF-MIB::linkDown IF-MIB::ifIndex i 1
sudo tail -n 5 /var/log/snmptrap/snmptrap.log
```

A trap de teste chega com origem `127.0.0.1` — só aparece no Zabbix se houver host com interface SNMP `127.0.0.1`. Para o teste real, derrube uma porta de teste no switch.

## 10. Troubleshooting

| Sintoma | Causa | Correção |
|---|---|---|
| Ícone **SNMP** vermelho | Timeout: ACL, credencial, UDP 161 | Teste `snmpget` **do proxy** (seção 5) |
| Ícone verde, mas itens *Não suportado* | OIDs inexistentes nesse modelo | Normal em template genérico; desative os itens ou use template do fabricante |
| Poucas interfaces descobertas | Filtros do template | Macros `{$NET.IF.IFNAME.MATCHES}`, `{$NET.IF.IFADMINSTATUS.MATCHES}` |
| Valores faltando / erros intermitentes | Equipamento não aguenta bulk | Desmarque *Usar requisições combinadas* ou reduza *Max. repetition count* |
| Contadores de tráfego zerando/negativos | OIDs de 32 bits em links rápidos | Use `ifHCInOctets`/`ifHCOutOctets` (64 bits) — padrão nos templates atuais |
| Trap não aparece | `snmptrapd` não grava, IP de origem sem host, `StartSNMPTrapper=0` | `tail` do arquivo; interface SNMP com o IP certo; log do proxy |
| SNMPv3 falha só em alguns equipamentos clonados (VMs, appliances do mesmo modelo) | **engineID** duplicado: o Zabbix confunde os equipamentos | Gere um engineID único em cada um (normalmente basta reconfigurar o SNMP ou mudar o sufixo do engineID) |
| `snmpget` funciona no v2c e falha no v3 só no UniFi | Combinação de auth/priv diferente da esperada | Teste com a mesma senha nas duas posições; se não resolver, use v2c com community forte |

## Checklist de validação

- [ ] `snmpget ... sysName.0` responde a partir do proxy
- [ ] Community `public` desativada nos equipamentos do cliente
- [ ] Credenciais em macros secretas, não digitadas no host
- [ ] Um switch com ícone SNMP verde e interfaces descobertas
- [ ] (Opcional) Trap de link down chegando em `snmptrap["linkDown"]`

---

[[12-agentes-implantacao|← Módulo 12]] · [[Início|🏠 Início]] · [[14-cadastro-hosts|Módulo 14 →]]
