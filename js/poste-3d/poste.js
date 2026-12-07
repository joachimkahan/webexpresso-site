// poste.js : lance la scène 3D du poste de démonstration (haut de l'accueil) après le premier affichage.
// Le titre, les boutons et l'image de secours sont déjà là ; la 3D ne démarre que si l'appareil peut la porter.
// Ce fichier et la scène sont réunis et compactés dans poste.min.js (_source/compacter_poste.py), que js/site.js
// télécharge d'avance quand la page est au repos et lance quand le poste approche de l'écran.
import { demarrer } from './poste-scene.js';

const poste = document.querySelector('[data-poste-ordinateur]');
const capture = /[?&]poste-capture\b/.test(location.search);   // mode d'atelier : produit l'image de secours

function webglPossible() {
    try {
        const c = document.createElement('canvas');
        return !!(window.WebGL2RenderingContext && c.getContext('webgl2'));
    } catch (e) {
        return false;
    }
}

function appareilModeste() {
    const c = navigator.connection;
    return !!((c && c.saveData) || (navigator.deviceMemory && navigator.deviceMemory < 4)
        || (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 2));
}

function lancer() {
    try { demarrer(poste, { capture }); } catch (e) { /* l'image de secours reste */ }
}

const sans3d = /[?&]poste-sans3d\b/.test(location.search);   // contrôle d'atelier : l'image de secours seule

if (poste && !sans3d && webglPossible() && (capture || !appareilModeste())) {
    const ensuite = () => ('requestIdleCallback' in window ? requestIdleCallback(lancer, { timeout: 900 }) : setTimeout(lancer, 120));
    if (document.readyState === 'complete') ensuite();
    else window.addEventListener('load', ensuite, { once: true });
}
