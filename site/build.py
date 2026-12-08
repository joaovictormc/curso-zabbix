"""Gera site/assets/js/data.js a partir das notas do vault (Módulos/ e Referência/Glossário.md).

Uso: python -X utf8 site/build.py   (rodar na raiz do vault)
"""
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SITE = ROOT / "site"

SHORT = {
    "00": "Arquitetura", "01": "Linux base", "02": "Server + PostgreSQL",
    "03": "Variante MySQL", "04": "DNS + NPM + NAT", "05": "Agent 2",
    "06": "Proxy nos clientes", "07": "Multi-cliente", "08": "Monitoramento prático",
    "09": "Alertas", "10": "Grafana", "11": "Operação",
    "12": "Agentes avançado", "13": "SNMP", "14": "Cadastro de hosts", "15": "Bancos de dados",
    "16": "Base de erros",
}
OBSIDIAN_ONLY = ("> [!info] Módulo", "> **Pré-requisitos:**", "> **Progresso:**")
TASK_RE = re.compile(r"^\s*(?:[-*]|\d+\.) \[[ xX]\] ", re.M)


def split_frontmatter(text: str):
    if not text.startswith("---\n"):
        return {}, text
    end = text.index("\n---\n", 4)
    meta = {}
    for line in text[4:end].splitlines():
        key, _, val = line.partition(":")
        meta[key.strip()] = val.strip().strip('"')
    return meta, text[end + 5:]


def clean_body(body: str) -> str:
    lines = [l for l in body.splitlines() if not l.startswith(OBSIDIAN_ONLY)]
    text = "\n".join(lines)
    # remove rodapé de navegação do Obsidian (último '---' seguido de links)
    text = re.sub(r"\n---\n\s*\n?(\[\[[^\n]*)\s*$", "\n", text)
    return text.strip() + "\n"


def build():
    modules = []
    for path in sorted((ROOT / "Módulos").glob("[0-9][0-9]-*.md")):
        meta, body = split_frontmatter(path.read_text(encoding="utf-8"))
        num = path.stem[:2]
        md = clean_body(body)
        modules.append({
            "id": f"m{num}",
            "num": num,
            "file": path.stem,
            "titulo": meta.get("titulo", path.stem),
            "short": SHORT.get(num, meta.get("titulo", path.stem)),
            "tempo": int(meta.get("tempo_estimado", "30")),
            "nivel": meta.get("nivel", ""),
            "optional": "opcional" in meta.get("tags", ""),
            "pre": [f"m{p[:2]}" for p in re.findall(r"\[\[(\d{2}-[^\]]+)\]\]", meta.get("pre_requisitos", ""))],
            "tasks": len(TASK_RE.findall(md)),
            "md": md,
        })
    _, gloss = split_frontmatter((ROOT / "Referência" / "Glossário.md").read_text(encoding="utf-8"))

    data = json.dumps({"modules": modules, "glossario": gloss}, ensure_ascii=False, indent=1)
    js = "// Gerado por site/build.py a partir do vault — não edite à mão.\nwindow.COURSE_DATA = " + data + ";\n"
    out = SITE / "assets" / "js" / "data.js"
    out.write_text(js, encoding="utf-8", newline="\n")
    print(f"{out} — {len(modules)} módulos, {sum(m['tasks'] for m in modules)} itens de checklist, {len(js)//1024} KB")


if __name__ == "__main__":
    build()
