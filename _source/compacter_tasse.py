#!/usr/bin/env python3
"""compacter_tasse.py : réunit la tasse en 3D et le moteur 3D en un seul fichier léger, `js/tasse-3d/tasse.min.js`.

À relancer après toute retouche de `js/tasse-3d/*.js` ou de `js/vendor/three/`, avant `construire.py` :
    py -3 -B _source/compacter_tasse.py
Demande Node et esbuild (celui du chantier, voir ESBUILD ; sinon la variable d'environnement ESBUILD).
"""
import hashlib
import os
import subprocess
import sys
from pathlib import Path

SITE = Path(__file__).resolve().parent.parent
SORTIE = SITE / "js" / "tasse-3d" / "tasse.min.js"
ESBUILD = SITE.parent / "Phase 2 _ Template et master prompt" / "outils" / "node" / "node_modules" / "esbuild" / "bin" / "esbuild"


def empreinte_sources() -> str:
    """Empreinte des fichiers réunis (fins de ligne ramenées à LF)."""
    fichiers = sorted(p for p in (SITE / "js").rglob("*.js")
                      if p.parent.name == "tasse-3d" and p != SORTIE or "vendor" in p.parts)
    h = hashlib.sha256()
    for f in fichiers:
        h.update(f.read_bytes().replace(b"\r\n", b"\n"))
    return h.hexdigest()[:12]


def a_jour() -> bool:
    """Vrai si le fichier compacté correspond aux sources actuelles."""
    if not SORTIE.exists():
        return False
    with SORTIE.open(encoding="utf-8") as f:
        return f"sources:{empreinte_sources()}" in f.readline()


def compacter() -> None:
    """Produit le fichier compacté avec esbuild."""
    outil = os.environ.get("ESBUILD", str(ESBUILD))
    subprocess.run(["node", outil, str(SITE / "js" / "tasse-3d" / "tasse.js"), "--bundle", "--minify", "--format=esm",
                    f"--banner:js=/* sources:{empreinte_sources()} | three.js, licence MIT : js/vendor/three/LICENSE */",
                    f"--outfile={SORTIE}"], check=True)


if __name__ == "__main__":
    sys.dont_write_bytecode = True
    compacter()
