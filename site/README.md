# Site do curso

Site estático (HTML + CSS + JavaScript), sem servidor de aplicação. O conteúdo vem das notas do vault.

```
site/
├── index.html
├── build.py              ← gera assets/js/data.js a partir de Módulos/ e Referência/
└── assets/
    ├── css/style.css
    └── js/
        ├── app.js        ← navegação, busca, progresso, "Seus valores", tema
        └── data.js       ← GERADO — não editar à mão
```

## Atualizar após editar as notas

Na raiz do vault:

```bash
python -X utf8 site/build.py
```

## Abrir localmente

Duplo clique em `site/index.html`, ou com servidor local:

```bash
python -m http.server 8000 --directory site
# http://localhost:8000
```

## Publicar (opcional)

Envie o conteúdo de `site/` (sem `build.py`) para qualquer hospedagem estática, por exemplo um subdomínio `curso.empresa.com.br` na HostGator: cPanel → Gerenciador de Arquivos → pasta do subdomínio → upload.

Bibliotecas carregadas por CDN (precisam de internet): marked 12.0.2, highlight.js 11.9.0, Google Fonts.
Progresso, valores personalizados e tema ficam no `localStorage` do navegador.
