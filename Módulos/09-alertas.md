---
modulo: 9
titulo: "Alertas: E-mail, Telegram, Escalonamento"
status: a-fazer
tempo_estimado: 60
nivel: intermediário
pre_requisitos: ["[[07-organizacao-multicliente]]"]
tags: [zabbix, curso/modulo, tema/alertas]
aliases: ["Módulo 09", "Alertas: E-mail, Telegram, Escalonamento"]
---
# 09 — Alertas: E-mail, Telegram, Ações por Cliente

> [!info] Módulo 09 · ⏱ ~60 min · Nível intermediário
> **Pré-requisitos:** [[07-organizacao-multicliente]]
> **Progresso:** altere `status` nas propriedades (a-fazer → em-andamento → concluido). Painel: [[Progresso.base|📊 Progresso]]

Cadeia: **Trigger → Problema → Ação → Operação → Usuário → Mídia → Tipo de mídia**.

## 1. Tipo de mídia: E-mail

**Alertas → Tipos de mídia → Email** → editar:

| Campo | Valor |
|---|---|
| Provedor de e-mail | `Office365` / `Gmail` / `SMTP genérico` (presets do 7.0) |
| E-mail | `alertas@empresa.com.br` |
| Senha | senha de app (Gmail/M365 com MFA exigem *senha de app* ou relay) |
| Formato da mensagem | HTML |

Botão **Testar** → enviar para seu e-mail.

## 2. Tipo de mídia: Telegram

1. No Telegram, fale com **@BotFather** → `/newbot` → anote o **token**.
2. Crie um grupo por cliente (ex.: "Alertas CLIENTEA - Equipe") e adicione o bot.
3. Mande uma mensagem no grupo e obtenha o **chat ID**:

```bash
curl -s "https://api.telegram.org/bot<TOKEN>/getUpdates" | jq '.result[].message.chat | {id, title}'
```

Grupos têm ID negativo (ex.: `-1001234567890`).

4. **Alertas → Tipos de mídia → Telegram** → parâmetro `api_token` = token do bot. `api_parse_mode` = `HTML`. Habilitar.
5. **Testar** com `api_chat_id` = chat ID.

## 3. Modelos de mensagem em português

No tipo de mídia → aba **Modelos de mensagem**:

**Problema**

Assunto: `🔴 {EVENT.SEVERITY}: {EVENT.NAME}`

```
<b>{EVENT.SEVERITY}</b> — {EVENT.NAME}
Cliente/host: <b>{HOST.NAME}</b>
Início: {EVENT.DATE} {EVENT.TIME}
Dados: {EVENT.OPDATA}
ID: {EVENT.ID}
```

**Recuperação**

Assunto: `✅ Resolvido: {EVENT.NAME}`

```
✅ <b>Resolvido</b> — {EVENT.NAME}
Host: <b>{HOST.NAME}</b>
Duração: {EVENT.DURATION}
Resolvido em: {EVENT.RECOVERY.DATE} {EVENT.RECOVERY.TIME}
```

**Atualização** (reconhecimento/comentário)

```
💬 {USER.FULLNAME} {EVENT.UPDATE.ACTION} o problema
{EVENT.NAME} — {HOST.NAME}
{EVENT.UPDATE.MESSAGE}
```

## 4. Quem recebe: usuários de notificação

Ações enviam para **usuários** ou **grupos de usuários**; cada usuário tem suas mídias.

| Usuário | Grupo | Mídia |
|---|---|---|
| `tecnico.joao` | `Técnicos` | Telegram (chat pessoal), E-mail |
| `notif-clientea` | `CLIENTEA - Notificação` | Telegram → chat do grupo "Alertas CLIENTEA - Equipe" |
| `coordenador` | `Técnicos` | E-mail + Telegram |

**Usuários → Usuários → usuário → aba Mídia → Adicionar**: tipo Telegram, *Enviar para* = chat ID, *Usar se severidade* conforme perfil, *Quando ativo* `1-7,00:00-24:00`.

## 5. Ação por cliente com escalonamento

**Alertas → Ações → Ações de trigger → Criar ação** `Alertas CLIENTEA`

### Condições (cálculo E)

| Condição | Valor |
|---|---|
| Grupo de hosts | é igual a `Clientes/CLIENTEA` |
| Severidade da trigger | é maior ou igual a `Média` |
| Problema está suprimido | não (padrão: não alerta em manutenção) |

### Operações

*Duração padrão do passo*: `30m`. ✅ Pausar operações para problemas suprimidos. ✅ Pausar para problemas sintoma.

| Passos | Enviar para | Condição |
|---|---|---|
| 1 – 1 | `notif-clientea` (grupo Telegram da equipe) | — |
| 2 – 2 | grupo `Técnicos` (e-mail + Telegram pessoal) | Evento não reconhecido |
| 3 – 0 | `coordenador` | Evento não reconhecido |

Resultado: alerta imediato no grupo; sem reconhecimento em 30 min → técnicos; 60 min → coordenador, repetindo a cada 30 min.

### Operações de recuperação / atualização

- Recuperação: *Notificar todos os envolvidos*
- Atualização: *Notificar todos os envolvidos*

## 6. Alertas da própria plataforma

Ação `Plataforma` — condição *Grupo de hosts* = `Zabbix servers` ou `Proxies`, severidade ≥ Média → `Técnicos`. Inclui os alertas de **proxy last seen** (cliente sem comunicação).

## 7. Reduzir ruído

| Técnica | Como |
|---|---|
| Dependência de trigger | "Host X indisponível" depende de "Switch core do cliente indisponível" → só o switch alerta |
| Proxy fora do ar | O 7.0 suspende avaliação de `nodata()` de hosts cujo proxy ficou offline (modo padrão, não `strict`) → evita avalanche |
| Histerese | Expressão de recuperação: alerta em `> 90`, recupera em `< 80` |
| Duração mínima | `min(/host/item,5m)>90` em vez de `last()>90` |
| Manutenções | Janelas planejadas por cliente ([[07-organizacao-multicliente\|módulo 07]]) |
| Severidade por macro | Contexto de macro: `{$VFS.FS.PUSED.MAX.CRIT:"C:"}` = 95 |

## 8. Teste ponta a ponta

1. Em um host de teste, crie item trapper `teste.alerta` (tipo *Zabbix trapper*, numérico).
2. Trigger: `last(/CLIENTEA-TESTE/teste.alerta)=1`, severidade *Média*.
3. Disparo (do proxy do cliente, pois o host é monitorado por ele):

```bash
zabbix_sender -z 127.0.0.1 -s CLIENTEA-TESTE -k teste.alerta -o 1
sleep 60
zabbix_sender -z 127.0.0.1 -s CLIENTEA-TESTE -k teste.alerta -o 0
```

4. Verifique **Relatórios → Log de ações** (enviado / falhou + motivo).

## Checklist de validação

- [ ] Teste do tipo de mídia E-mail e Telegram OK
- [ ] Ação do cliente envia no grupo Telegram em < 1 min
- [ ] Escalonamento chega aos técnicos se não reconhecido
- [ ] Mensagem de recuperação chega
- [ ] Alerta de proxy offline chega

---

[[08-monitoramento-pratico|← Módulo 08]] · [[Início|🏠 Início]] · [[10-grafana-docker|Módulo 10 →]]
