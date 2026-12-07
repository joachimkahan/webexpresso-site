#!/usr/bin/env python3
"""compacter_poste.py : réunit le poste de démonstration en 3D (haut de l'accueil) et le moteur 3D en un seul fichier
léger, `js/poste-3d/poste.min.js`. Même procédé que la tasse (compacter_tasse.py).

À relancer après toute retouche de `js/poste-3d/*.js` ou de `js/vendor/three/`, avant `construire.py` :
    py -3 -B _source/compacter_poste.py
Demande Node et esbuild (celui du chantier ; sinon la variable d'environnement ESBUILD).
"""
import hashlib
import os
import subprocess
import sys

sys.dont_write_bytecode = True
from compacter_tasse import ESBUILD, SITE

DOSSIER = SITE / "js" / "poste-3d"
SORTIE = DOSSIER / "poste.min.js"


def empreinte_sources() -> str:
    """Empreinte des fichiers réunis (fins de ligne ramenées à LF)."""
    fichiers = sorted(p for p in (SITE / "js").rglob("*.js")
                      if p.parent == DOSSIER and p != SORTIE or "vendor" in p.parts)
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
    subprocess.run(["node", outil, str(DOSSIER / "poste.js"), "--bundle", "--minify", "--format=esm",
                    f"--banner:js=/* sources:{empreinte_sources()} | three.js, licence MIT : js/vendor/three/LICENSE */",
                    f"--outfile={SORTIE}"], check=True)


if __name__ == "__main__":
    compacter()
