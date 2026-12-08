// poste.js : lance la scène 3D du poste de démonstration (haut de l'accueil) dès que son fichier est là.
// Le titre, les boutons et l'image de secours sont déjà là ; la 3D ne démarre que si l'appareil peut la porter.
// Ce fichier et la scène sont réunis et compactés dans poste.min.js (_source/compacter_poste.py), que js/site.js
// télécharge d'avance quand la page est au repos et lance quand le poste approche de l'écran.
import { demarrer } from './poste-scene.js';

const poste = document.querySelector('[data-poste-ordinateur]');
const capture = /[?&]poste-capture\b/.test(location.search);   // mode d'atelier : produit l'image de secours
const captureTasse = /[?&]poste-capture-tasse\b/.test(location.search);   // … ou la tasse seule de l'image d'attente

// Pas de contexte d'essai (il coûtait ~0,3 s au démarrage) : si WebGL 2 manque malgré tout, la scène renonce
// d'elle-même à la création du rendu et l'image de secours reste.
function webglPossible() {
    return !!window.WebGL2RenderingContext;
}

function appareilModeste() {
    const c = navigator.connection;
    return !!((c && c.saveData) || (navigator.deviceMemory && navigator.deviceMemory < 4)
        || (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 2));
}

function lancer() {
    try { demarrer(poste, { capture, captureTasse }); } catch (e) { /* l'image de secours reste */ }
}

const sans3d = /[?&]poste-sans3d\b/.test(location.search);   // contrôle d'atelier : l'image de secours seule

if (poste && !sans3d && webglPossible() && (capture || !appareilModeste())) {
    lancer();   // sans attendre la fin du chargement de la page : la tasse et l'arrivée de l'écran viennent avec le reste
}
