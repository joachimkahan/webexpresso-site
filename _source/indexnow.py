"""Prévient Bing (et Yandex, Seznam, Naver) des pages du site via IndexNow.

Usage :  python _source/indexnow.py            -> toutes les pages du sitemap
         python _source/indexnow.py URL [URL]  -> seulement ces pages
À lancer APRÈS la mise en ligne (la clé doit déjà être lisible sur le site).
"""
import json, re, sys, glob, os, urllib.request

RACINE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
HOTE = "webexpresso.fr"
cle_fichier = [f for f in glob.glob(os.path.join(RACINE, "*.txt")) if re.fullmatch(r"[0-9a-f]{32}\.txt", os.path.basename(f))]
if len(cle_fichier) != 1:
    sys.exit("Fichier de clé IndexNow introuvable (ou en double) à la racine.")
CLE = os.path.basename(cle_fichier[0])[:-4]

if len(sys.argv) > 1:
    urls = sys.argv[1:]
else:
    xml = open(os.path.join(RACINE, "sitemap.xml"), encoding="utf-8").read()
    urls = re.findall(r"<loc>([^<]+)</loc>", xml)

corps = json.dumps({"host": HOTE, "key": CLE, "keyLocation": f"https://{HOTE}/{CLE}.txt", "urlList": urls}).encode()
req = urllib.request.Request("https://api.indexnow.org/indexnow", corps, {"Content-Type": "application/json; charset=utf-8"})
try:
    with urllib.request.urlopen(req) as r:
        print(r.status, "-", len(urls), "adresses envoyées")
except urllib.error.HTTPError as e:
    print(e.code, e.reason)
