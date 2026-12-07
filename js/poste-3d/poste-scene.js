// poste-scene.js : le poste de démonstration en 3D (écran sur pied en métal brossé, clavier), posé sur le comptoir dessiné
// en CSS (_source/ajouts-poste.css).
// Construit par le code. Les touches mises en valeur pilotent l'écran : exemple précédent / suivant, rapprocher,
// éloigner, déplacer la vue, changer la teinte. Rendu seulement pendant un geste, une transition ou un ressort.
import * as THREE from '../vendor/three/three.module.js';
import { RoomEnvironment } from '../vendor/three/addons/environments/RoomEnvironment.js';

// Les textes que le script écrit, dans la langue de la page (français par défaut)
const ANGLAIS = /^en(-|$)/i.test(document.documentElement.lang || '');
const EXEMPLES = [
    { id: 'grand-nom', nom: 'Le Grand Nom, pour un ébéniste', en: 'The Big Name, for a cabinetmaker' },
    { id: 'fenetre', nom: 'La Fenêtre, pour un vigneron', en: 'The Window, for a winegrower' },
    { id: 'deux-moities', nom: 'Deux moitiés, pour un torréfacteur', en: 'Two Halves, for a coffee roaster' },
    { id: 'arche', nom: 'L’Arche, pour un traiteur', en: 'The Arch, for a caterer' },
    { id: 'colonnes', nom: 'Les Colonnes, pour un caviste', en: 'The Columns, for a wine shop' },
    { id: 'plan-et-piece', nom: 'Plan et pièce, pour un menuisier', en: 'Plan and Piece, for a joiner' },
].map((e) => ({ id: e.id, nom: ANGLAIS ? e.en : e.nom }));
const TEINTES = [
    { id: 'maquette', nom: 'teinte d’origine', en: 'original colours' },
    { id: 'cobalt', nom: 'teinte cobalt', en: 'cobalt colours' },
    { id: 'foret', nom: 'teinte forêt', en: 'forest colours' },
].map((t) => ({ id: t.id, nom: ANGLAIS ? t.en : t.nom }));
const ZOOMS = [1, 1.3, 1.65];

const ANGLE_REPOS = 0;           // droit, de face, au repos
const ANGLE_ARRIVEE = -0.52;     // au lancement de la page, tourné de 30° : il pivote une fois et finit droit
const ELEVATION = 0.30;          // la caméra regarde le bureau d'un peu au-dessus (23°)
const ANGLE_MAX = 0.62;          // le glisser ne retourne jamais l'ordinateur
const ELEV_MAX = 0.14;
const DISTANCE = 5.75;          // rapproché : écran et clavier prennent plus de place (6.65 avant)
const VISEE = new THREE.Vector3(0.04, 0.81, 0.06);    // visée un peu plus haute : le poste descend, la légende au-dessus reste libre
const VISEE_X_GRAND = -0.15;     // dès 1000 px, le poste est décalé à droite en permanence (au centre sur tablette et téléphone)
const ECRAN_L = 1024, ECRAN_H = 640;

const lisse = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const sortir = (t) => 1 - Math.pow(1 - t, 3);
const borne = THREE.MathUtils.clamp;

/* ── Couleurs lues dans les jetons (OKLCH → sRGB par un pixel de canevas) ── */
let pixel = null;
function octets(texte) {
    if (!pixel) {
        const c = document.createElement('canvas');
        c.width = c.height = 1;
        pixel = c.getContext('2d', { willReadFrequently: true });
    }
    pixel.clearRect(0, 0, 1, 1);
    pixel.fillStyle = '#808080';
    pixel.fillStyle = texte;
    pixel.fillRect(0, 0, 1, 1);
    const d = pixel.getImageData(0, 0, 1, 1).data;
    return [d[0], d[1], d[2]];
}
const rgb = (o, a = 1) => `rgba(${o[0]},${o[1]},${o[2]},${a})`;
const melange = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
const couleur = (o) => new THREE.Color().setRGB(o[0] / 255, o[1] / 255, o[2] / 255, THREE.SRGBColorSpace);

function toile(l, h) {
    const c = document.createElement('canvas');
    c.width = l;
    c.height = h;
    return c;
}
function hasard(graine) {
    let s = graine >>> 0;
    return () => {
        s = (s * 1664525 + 1013904223) >>> 0;
        return s / 4294967296;
    };
}
function texture(c, repete) {
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    if (repete) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return t;
}

/* ── Formes ── */
function rectArrondi(l, h, r) {
    const s = new THREE.Shape();
    const x = -l / 2, y = -h / 2;
    s.moveTo(x + r, y);
    s.lineTo(x + l - r, y);
    s.quadraticCurveTo(x + l, y, x + l, y + r);
    s.lineTo(x + l, y + h - r);
    s.quadraticCurveTo(x + l, y + h, x + l - r, y + h);
    s.lineTo(x + r, y + h);
    s.quadraticCurveTo(x, y + h, x, y + h - r);
    s.lineTo(x, y + r);
    s.quadraticCurveTo(x, y, x + r, y);
    return s;
}
// Boîte aux arêtes adoucies, centrée, d'empreinte l × h et d'épaisseur e (le long de z).
function boite(l, h, e, r, b, segments = 4) {
    const g = new THREE.ExtrudeGeometry(rectArrondi(l - 2 * b, h - 2 * b, Math.max(0.001, r - b)), {
        depth: Math.max(0.0005, e - 2 * b), bevelEnabled: true, bevelThickness: b, bevelSize: b,
        bevelSegments: segments, curveSegments: 10,
    });
    g.translate(0, 0, -(e - 2 * b) / 2);
    g.computeVertexNormals();
    return g;
}
// La même, couchée : empreinte l (x) × p (z), hauteur e vers le haut, base à y = 0.
function pave(l, p, e, r, b, segments) {
    const g = boite(l, p, e, r, b, segments);
    g.rotateX(-Math.PI / 2);
    g.translate(0, e / 2, 0);
    return g;
}

// Réunit des géométries non indexées (position, normale, uv) en une seule.
function fusionner(geos) {
    const g = new THREE.BufferGeometry();
    ['position', 'normal', 'uv'].forEach((nom) => {
        const parts = geos.map((x) => (x.index ? x.toNonIndexed() : x).getAttribute(nom));
        const n = parts[0].itemSize, tout = new Float32Array(parts.reduce((s, a) => s + a.count * n, 0));
        let o = 0;
        parts.forEach((a) => { tout.set(a.array.subarray(0, a.count * n), o); o += a.count * n; });
        g.setAttribute(nom, new THREE.BufferAttribute(tout, n));
    });
    geos.forEach((x) => x.dispose());
    return g;
}

/* ── Matières peintes ── */
function texOmbre(nuit) {
    const c = toile(128, 128);
    const x = c.getContext('2d');
    const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, rgb(nuit, 0.55));
    g.addColorStop(0.5, rgb(nuit, 0.32));
    g.addColorStop(1, rgb(nuit, 0));
    x.fillStyle = g;
    x.fillRect(0, 0, 128, 128);
    return texture(c, false);
}
// Les signes gravés sur les touches : un léger creux sombre décalé, puis le trait clair.
function texSigne(type, trait, creux, teintes) {
    const L = type === 'teinte' ? 256 : 128;
    const c = toile(L, 128);
    const x = c.getContext('2d');
    const dessiner = (dx, dy, couleurTrait) => {
        x.save();
        x.translate(L / 2 + dx, 64 + dy);
        x.strokeStyle = couleurTrait;
        x.fillStyle = couleurTrait;
        x.lineWidth = 15;
        x.lineCap = 'round';
        x.lineJoin = 'round';
        x.beginPath();
        if (type === 'gauche' || type === 'droite' || type === 'haut' || type === 'bas') {
            const rot = { droite: 0, bas: Math.PI / 2, gauche: Math.PI, haut: -Math.PI / 2 }[type];
            x.rotate(rot);
            x.moveTo(-12, -24);
            x.lineTo(14, 0);
            x.lineTo(-12, 24);
            x.stroke();
        } else if (type === 'plus' || type === 'moins') {
            x.moveTo(-24, 0);
            x.lineTo(24, 0);
            if (type === 'plus') { x.moveTo(0, -24); x.lineTo(0, 24); }
            x.stroke();
        } else if (type === 'teinte') {
            [-70, 0, 70].forEach((px, i) => {
                x.beginPath();
                x.arc(px, 0, 27, 0, Math.PI * 2);
                x.fillStyle = teintes ? teintes[i] : couleurTrait;
                x.fill();
            });
        }
        x.restore();
    };
    dessiner(0, 3, creux);
    dessiner(0, 0, trait);
    return texture(c, false);
}

/* ── La scène ── */
export function demarrer(poste, options) {
    const capture = !!(options && options.capture);
    const zone = poste.querySelector('[data-poste-scene]');
    if (!zone || poste.dataset.posteLance) return null;
    poste.dataset.posteLance = '1';

    const mouvementReduit = window.matchMedia('(prefers-reduced-motion: reduce)');
    let reduit = mouvementReduit.matches && !capture;
    // « Arrêter les animations » (pied de page, js/site.js) : ni pivot d'arrivée, ni défilement automatique
    const racineHtml = document.documentElement;
    const coupee = racineHtml.classList.contains('ambiance-coupee') && !capture;
    const auDoigt = window.matchMedia('(pointer: coarse)').matches;

    let renderer;
    try {
        renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: capture });
    } catch (e) {
        delete poste.dataset.posteLance;
        return null;
    }
    renderer.setClearAlpha(0);
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.toneMappingExposure = 1.0;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.shadowMap.autoUpdate = false;
    renderer.setPixelRatio(capture ? 1 : Math.min(window.devicePixelRatio || 1, auDoigt ? 1.5 : 2));
    const canevas = renderer.domElement;
    canevas.setAttribute('aria-hidden', 'true');
    zone.appendChild(canevas);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(22, 8 / 7, 0.5, 40);

    // Lumière d'environnement : la pièce calculée, murs assombris, deux boîtes à lumière pour des reflets nets.
    const pmrem = new THREE.PMREMGenerator(renderer);
    const piece = new RoomEnvironment();
    piece.traverse((o) => { if (o.isMesh && o.material.side === THREE.BackSide) o.material.color.setScalar(0.42); });
    const studio = new THREE.Group();
    studio.position.y = 3.5;
    piece.add(studio);
    [[5, 3.4, 5, -5, 3.5, 4.5], [1.4, 5, 2.4, 6, 1.5, 1]].forEach(([l, h, force, px, py, pz]) => {
        const b = new THREE.Mesh(new THREE.PlaneGeometry(l, h), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
        b.material.color.setScalar(force);
        b.position.set(px, py, pz);
        b.lookAt(0, 0.8, 0);
        studio.add(b);
    });
    const environnement = pmrem.fromScene(piece, 0.04).texture;
    piece.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
    pmrem.dispose();
    scene.environment = environnement;
    scene.environmentIntensity = 0.85;

    /* Couleurs du thème */
    const st = getComputedStyle(poste);
    const j = (n) => octets(st.getPropertyValue(n).trim() || '#808080');
    const papierBlanc = j('--papier-blanc'), papier = j('--papier'), lait = j('--papier-lait');
    const encre = j('--encre'), encreDouce = j('--encre-douce'), bleu = j('--bleu'), bleuFonce = j('--bleu-fonce');
    const caramel = j('--caramel'), bleuNuit = j('--bleu-nuit');
    const teintesSigne = ['--poste-terre', '--poste-cobalt', '--poste-foret'].map((n) => rgb(j(n)));

    const jetables = [];   // géométries, matières et textures à libérer à l'arrêt
    const garder = (o) => { jetables.push(o); return o; };

    const matiere = {
        coque: garder(new THREE.MeshStandardMaterial({ color: couleur(melange(papierBlanc, lait, 0.4)), roughness: 0.42 })),
        noir: garder(new THREE.MeshStandardMaterial({ color: couleur(melange(encre, [0, 0, 0], 0.55)), roughness: 0.2 })),
        metal: garder(new THREE.MeshStandardMaterial({ color: couleur(melange(papier, encreDouce, 0.15)), metalness: 1, roughness: 0.36 })),
        // métal brossé champagne : le pied et le cadre du clavier, accordés à la coque crème
        pied: garder(new THREE.MeshStandardMaterial({ color: couleur(melange(papierBlanc, caramel, 0.34)), metalness: 0.72, roughness: 0.3 })),
        touche: garder(new THREE.MeshStandardMaterial({ color: couleur(melange(papierBlanc, papier, 0.3)), roughness: 0.5 })),
        voyant: garder(new THREE.MeshStandardMaterial({ color: couleur(caramel), roughness: 0.4 })),
    };

    const poste3d = new THREE.Group();     // tourne au geste du visiteur
    scene.add(poste3d);
    const ombres = (o, porte, recoit) => { o.castShadow = porte; o.receiveShadow = recoit; return o; };
    const maille = (g, m, parent, porte = true, recoit = true) => {
        garder(g);
        const o = ombres(new THREE.Mesh(g, m), porte, recoit);
        parent.add(o);
        return o;
    };

    /* Ombres douces de contact, posées sur le comptoir */
    const nuit = melange(encre, bleuNuit, 0.3);
    const tOmbre = garder(texOmbre(nuit));
    const tache = (l, p, x, y, z, opacite, parent) => {
        const m = garder(new THREE.MeshBasicMaterial({ map: tOmbre, transparent: true, depthWrite: false, opacity: opacite, toneMapped: false }));
        const o = maille(new THREE.PlaneGeometry(l, p), m, parent, false, false);
        o.rotation.x = -Math.PI / 2;
        o.position.set(x, y, z);
        o.renderOrder = 1;
        return o;
    };

    const U = 0.076;
    const KL = 19.2 * U, KP = 5.75 * U, KE = 0.05;
    const CLAVIER_X = -0.12, CLAVIER_Z = 0.4;

    /* L'écran */
    const ecranG = new THREE.Group();
    ecranG.position.set(0, 0, -0.36);
    poste3d.add(ecranG);
    const BAS = 0.5, L_E = 1.6, H_E = 1.0, MENTON = 0.11, BORD = 0.055;
    const LO = L_E + 2 * BORD, HO = H_E + MENTON + BORD;
    const yCentre = BAS + HO / 2, yEcran = BAS + MENTON + H_E / 2;
    const facade = maille(boite(LO, HO, 0.07, 0.05, 0.016), matiere.coque, ecranG);
    facade.position.set(0, yCentre, 0);
    const dos = maille(boite(1.24, 0.78, 0.13, 0.16, 0.055, 5), matiere.coque, ecranG);
    dos.position.set(0, yCentre - 0.02, -0.085);
    const cadreNoir = maille(new THREE.PlaneGeometry(L_E + 0.03, H_E + 0.03), matiere.noir, ecranG, false, false);
    cadreNoir.position.set(0, yEcran, 0.0352);
    const voyant = maille(new THREE.CircleGeometry(0.011, 20), matiere.voyant, ecranG, false, false);
    voyant.position.set(LO / 2 - 0.12, BAS + MENTON / 2, 0.0352);

    // La toile de l'écran, redessinée seulement quand elle change
    const toileEcran = toile(ECRAN_L, ECRAN_H);
    const ctx = toileEcran.getContext('2d');
    const tEcran = garder(texture(toileEcran, false));
    tEcran.anisotropy = renderer.capabilities.getMaxAnisotropy();
    tEcran.minFilter = THREE.LinearMipmapLinearFilter;
    const vitre = garder(new THREE.MeshStandardMaterial({
        color: couleur([0, 0, 0]), emissive: couleur([255, 255, 255]), emissiveMap: tEcran,
        roughness: 0.14, metalness: 0, envMapIntensity: 0.55, toneMapped: false,
    }));
    const ecran = maille(new THREE.PlaneGeometry(L_E, H_E), vitre, ecranG, false, false);
    ecran.position.set(0, yEcran, 0.0356);
    // Le reflet du verre : une bande claire très légère qui glisse quand l'ordinateur tourne
    const tReflet = (() => {
        const c = toile(256, 256);
        const x = c.getContext('2d');
        const g = x.createLinearGradient(0, 0, 256, 256);
        g.addColorStop(0, rgb(papierBlanc, 0));
        g.addColorStop(0.38, rgb(papierBlanc, 0));
        g.addColorStop(0.47, rgb(papierBlanc, 0.9));
        g.addColorStop(0.53, rgb(papierBlanc, 0.55));
        g.addColorStop(0.64, rgb(papierBlanc, 0));
        g.addColorStop(1, rgb(papierBlanc, 0));
        x.fillStyle = g;
        x.fillRect(0, 0, 256, 256);
        return garder(texture(c, false));
    })();
    tReflet.wrapS = THREE.ClampToEdgeWrapping;
    const reflet = maille(new THREE.PlaneGeometry(L_E, H_E), garder(new THREE.MeshBasicMaterial({
        map: tReflet, transparent: true, opacity: 0.075, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
    })), ecranG, false, false);
    reflet.position.set(0, yEcran, 0.0362);
    reflet.renderOrder = 2;

    // Le pied : une base plate et fine, un bras plat incliné, une charnière au dos de l'écran, tout en métal brossé
    const BASE_Z = -0.19, BASE_E = 0.026;
    const base = maille(pave(0.66, 0.4, BASE_E, 0.1, 0.009, 3), matiere.pied, ecranG);
    base.position.z = BASE_Z;
    const rotule = new THREE.Vector3(0, yCentre - 0.07, -0.205);
    const pied = new THREE.Vector3(0, BASE_E - 0.004, BASE_Z - 0.14);
    const axe = rotule.clone().sub(pied);
    const longueur = axe.length() + 0.05;
    const formeBras = rectArrondi(0.18 - 0.018, longueur - 0.018, 0.022);
    const fente = rectArrondi(0.062, 0.2, 0.031);
    const trou = new THREE.Path(fente.getPoints(12).map((pt) => new THREE.Vector2(pt.x, pt.y - longueur * 0.2)).reverse());
    formeBras.holes.push(trou);
    const gBras = new THREE.ExtrudeGeometry(formeBras, { depth: 0.032 - 0.018, bevelEnabled: true, bevelThickness: 0.009, bevelSize: 0.009, bevelSegments: 3, curveSegments: 10 });
    gBras.translate(0, 0, -(0.032 - 0.018) / 2);
    gBras.computeVertexNormals();
    const bras = maille(gBras, matiere.pied, ecranG);
    bras.position.copy(pied).addScaledVector(axe, 0.5);
    bras.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), axe.clone().normalize());
    const platine = maille(boite(0.3, 0.26, 0.022, 0.05, 0.007), matiere.coque, ecranG);
    platine.position.set(0, rotule.y, -0.158);
    const charniere = maille(new THREE.CylinderGeometry(0.036, 0.036, 0.26, 40), matiere.pied, ecranG);
    charniere.rotation.z = Math.PI / 2;
    charniere.position.copy(rotule);
    const bague = (x) => {
        const b2 = maille(new THREE.CylinderGeometry(0.039, 0.039, 0.012, 40), matiere.noir, ecranG, false, false);
        b2.rotation.z = Math.PI / 2;
        b2.position.set(x, rotule.y, rotule.z);
    };
    bague(-0.095);
    bague(0.095);
    tache(1.0, 0.7, 0, 0.0008, BASE_Z, 0.85, ecranG);

    /* Le clavier : cadre en métal brossé, fond sombre, touches crème sculptées et gravées */
    const clavier = new THREE.Group();
    clavier.position.set(CLAVIER_X, 0, CLAVIER_Z);
    clavier.rotation.x = 0.035;
    poste3d.add(clavier);
    maille(pave(KL, KP, KE, 0.05, 0.012, 3), matiere.pied, clavier);
    tache(KL * 1.14, KP * 1.6, 0, 0.001, 0.01, 0.75, clavier);
    const HAUT_T = 0.03, BASE_T = KE - 0.012, JEU = 0.0055;
    // le fond où les touches sont plantées : un gris chaud mat, deux creux (lettres, puis commandes) séparés par le métal
    const fond = garder(new THREE.MeshStandardMaterial({ color: couleur(melange(papier, encreDouce, 0.42)), roughness: 0.75 }));
    [[0, 15], [15.5, 18.5]].forEach(([de, a]) => {
        const m = 0.13 * U, l = (a - de) * U + 2 * m, p = 5 * U + 2 * m;
        const puits = maille(pave(l, p, 0.004, 0.016, 0.0015, 2), fond, clavier, false, true);
        puits.position.set(-KL / 2 + 0.38 * U + ((de + a) / 2) * U, KE - 0.0035, -KP / 2 + 0.38 * U + 2.5 * U);
    });
    // une touche : la jupe large, puis le dessus plus étroit et adouci, comme une vraie touche moulée
    const formesTouches = new Map();
    const formeTouche = (l) => {
        if (!formesTouches.has(l)) {
            const w = l * U - JEU, d = U - JEU;
            const jupe = pave(w, d, 0.02, 0.011, 0.004, 3);
            const dessus = pave(w - 0.011, d - 0.013, 0.012, 0.009, 0.0045, 4);
            dessus.translate(0, HAUT_T - 0.012, -0.0015);
            formesTouches.set(l, garder(fusionner([jupe, dessus])));
        }
        return formesTouches.get(l);
    };
    const xK = (cumul, l) => -KL / 2 + 0.38 * U + (cumul + l / 2) * U;
    const zK = (rang) => -KP / 2 + 0.38 * U + (rang + 0.5) * U;
    const RANGS = [
        [...Array(13).fill(1), 2],
        [1.5, ...Array(12).fill(1), 1.5],
        [1.75, ...Array(11).fill(1), 2.25],
        [2.25, ...Array(10).fill(1), 2.75],
        [1.25, 1.25, 1.25, 6.25, 1.25, 1.25, 1.25, 1.25],
    ];
    // les signes imprimés, clavier français ; « bas|haut » quand la touche en porte deux
    const LEGENDES = [
        ['²', '&|1', 'é|2', '"|3', "'|4", '(|5', '-|6', 'è|7', '_|8', 'ç|9', 'à|0', ')|°', '=|+', '⌫'],
        ['⇥', 'A', 'Z', 'E', 'R', 'T', 'Y', 'U', 'I', 'O', 'P', '^|¨', '$|£', ''],
        ['⇪', 'Q', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L', 'M', 'ù|%', '↵'],
        ['⇧', 'W', 'X', 'C', 'V', 'B', 'N', ',|?', ';|.', ':|/', '!|§', '⇧'],
        ['ctrl', '⌥', '⌘', '', '⌘', '⌥', 'fn', 'ctrl'],
    ];
    RANGS.forEach((rang, r) => {
        let cumul = 0;
        rang.forEach((l) => {
            const t = new THREE.Mesh(formeTouche(l), matiere.touche);
            ombres(t, true, true);
            t.position.set(xK(cumul, l), BASE_T, zK(r));
            clavier.add(t);
            cumul += l;
        });
    });
    // Toutes les gravures sur une seule feuille posée au ras des dessus de touches
    const PX = 1400;                                // pixels par mètre de clavier
    const feuille = toile(Math.round(KL * PX), Math.round(KP * PX));
    const tLegendes = garder(texture(feuille, false));
    tLegendes.anisotropy = renderer.capabilities.getMaxAnisotropy();
    function graver() {
        const x = feuille.getContext('2d');
        x.clearRect(0, 0, feuille.width, feuille.height);
        x.textAlign = 'center';
        x.textBaseline = 'middle';
        const police = (taille) => `600 ${taille}px Andika, "Segoe UI", "Segoe UI Symbol", sans-serif`;
        RANGS.forEach((rang, r) => {
            let cumul = 0;
            rang.forEach((l, i) => {
                const txt = LEGENDES[r][i] || '';
                const cx = (xK(cumul, l) + KL / 2) * PX, cz = (zK(r) - 0.0015 + KP / 2) * PX;
                cumul += l;
                if (!txt) return;
                const u = U * PX;
                const ecrire = (t, dx, dy, taille, alpha) => {
                    x.font = police(taille);
                    x.fillStyle = rgb(papierBlanc, 0.55 * alpha);     // filet clair sous le signe : il paraît imprimé, pas posé
                    x.fillText(t, cx + dx, cz + dy + 1.2);
                    x.fillStyle = rgb(melange(encreDouce, encre, 0.6), 0.92 * alpha);
                    x.fillText(t, cx + dx, cz + dy);
                };
                const mot = txt.length > 2 && !txt.includes('|');
                if (txt.includes('|')) {
                    const [bas, haut] = txt.split('|');
                    ecrire(haut, 0, -u * 0.18, u * 0.27, 0.8);
                    ecrire(bas, 0, u * 0.16, u * 0.29, 1);
                } else if (mot) {
                    // touches de fonction : petit mot en bas à gauche
                    x.textAlign = 'left';
                    ecrire(txt, -l * u / 2 + u * 0.2, u * 0.2, u * 0.21, 0.9);
                    x.textAlign = 'center';
                } else if (l > 1) {
                    x.textAlign = 'left';
                    ecrire(txt, -l * u / 2 + u * 0.2, u * 0.16, u * 0.3, 0.9);
                    x.textAlign = 'center';
                } else {
                    ecrire(txt, 0, 0, u * 0.36, 1);
                }
            });
        });
        tLegendes.needsUpdate = true;
    }
    graver();
    const plaqueLegendes = maille(new THREE.PlaneGeometry(KL, KP),
        garder(new THREE.MeshBasicMaterial({ map: tLegendes, transparent: true, depthWrite: false, toneMapped: false })), clavier, false, false);
    plaqueLegendes.rotation.x = -Math.PI / 2;
    plaqueLegendes.position.y = BASE_T + HAUT_T + 0.0006;
    plaqueLegendes.renderOrder = 2;

    // Les touches qui pilotent l'écran
    const X0 = 15.5;
    const matBleu = garder(new THREE.MeshStandardMaterial({ color: couleur(bleu), roughness: 0.42 }));
    const matCaramel = garder(new THREE.MeshStandardMaterial({ color: couleur(melange(encre, bleuNuit, 0.2)), roughness: 0.4 }));
    const signeClair = rgb(papierBlanc), creuxBleu = rgb(bleuFonce, 0.9);
    const ACTIVES = [
        { action: 'teinte', rang: 0, x: X0, l: 3, mat: matCaramel, signe: 'teinte' },
        { action: 'moins', rang: 1, x: X0, l: 1.5, mat: matBleu, signe: 'moins' },
        { action: 'plus', rang: 1, x: X0 + 1.5, l: 1.5, mat: matBleu, signe: 'plus' },
        { action: 'haut', rang: 3, x: X0 + 1, l: 1, mat: matBleu, signe: 'haut' },
        { action: 'precedent', rang: 4, x: X0, l: 1, mat: matBleu, signe: 'gauche' },
        { action: 'bas', rang: 4, x: X0 + 1, l: 1, mat: matBleu, signe: 'bas' },
        { action: 'suivant', rang: 4, x: X0 + 2, l: 1, mat: matBleu, signe: 'droite' },
    ];
    const zonesClic = [];
    const touches = {};
    const formeZone = garder(new THREE.BoxGeometry(1, 1, 1));
    const matZone = garder(new THREE.MeshBasicMaterial({ visible: false }));
    ACTIVES.forEach((a) => {
        const g = new THREE.Group();
        g.position.set(xK(a.x, a.l), BASE_T, zK(a.rang));
        clavier.add(g);
        const mat = a.mat.clone();
        garder(mat);
        const capuchon = ombres(new THREE.Mesh(formeTouche(a.l), mat), true, true);
        g.add(capuchon);
        const ts = garder(texSigne(a.signe, signeClair, a.signe === 'teinte' ? rgb(melange(encre, [0, 0, 0], 0.7), 0.8) : creuxBleu, teintesSigne));
        const signe = maille(new THREE.PlaneGeometry(a.signe === 'teinte' ? 1.5 * U : 0.62 * U, a.signe === 'teinte' ? 0.75 * U : 0.62 * U),
            garder(new THREE.MeshBasicMaterial({ map: ts, transparent: true, depthWrite: false, toneMapped: false })), g, false, false);
        signe.rotation.x = -Math.PI / 2;
        signe.position.y = HAUT_T + 0.0008;
        // zone de clic plus large que la touche (doigt)
        const z = new THREE.Mesh(formeZone, matZone);
        z.scale.set(a.l * U + 0.024, 0.02, U + 0.004);
        z.position.y = HAUT_T - 0.008;
        z.userData.action = a.action;
        g.add(z);
        zonesClic.push(z);
        touches[a.action] = { groupe: g, mat, base: mat.color.clone(), enfonce: 0, survol: 0 };
    });
    ecran.userData.action = 'ecran';
    zonesClic.push(ecran);

    /* Lumières */
    const principale = new THREE.DirectionalLight(couleur(papierBlanc), 2.8);
    principale.position.set(-3.2, 5.2, 3.6);
    principale.target.position.set(0, 0.4, 0);
    principale.castShadow = true;
    principale.shadow.mapSize.set(1024, 1024);
    const oc = principale.shadow.camera;
    oc.left = -2; oc.right = 2; oc.top = 2; oc.bottom = -2; oc.near = 2; oc.far = 12;
    principale.shadow.bias = -0.0005;
    principale.shadow.normalBias = 0.02;
    principale.shadow.radius = 4;
    scene.add(principale, principale.target);
    const contre = new THREE.DirectionalLight(couleur(melange(bleu, papierBlanc, 0.75)), 0.9);
    contre.position.set(3, 3, -3);
    scene.add(contre);

    /* ── L'écran : images, transitions ── */
    const images = new Map();
    function image(ex, te) {
        const cle = `${EXEMPLES[ex].id}-${TEINTES[te].id}`;
        if (!images.has(cle)) {
            const im = new Image();
            im.decoding = 'async';
            im.src = new URL(`../../assets/poste/ecrans/${cle}.webp`, import.meta.url).href;
            images.set(cle, im.decode().then(() => im).catch(() => null));
        }
        return images.get(cle);
    }
    const vue = { ex: 0, te: 0, zoom: 1, pan: 0, img: null, glisse: null, volet: null };
    function peindreVue(im, dx, zoom, pan) {
        if (!im) return;
        const vl = ECRAN_L / zoom, vh = ECRAN_H / zoom;
        const cx = ECRAN_L / 2, cy = ECRAN_H / 2 + pan * (ECRAN_H - vh) / 2;
        const k = im.naturalWidth / ECRAN_L;
        ctx.drawImage(im, (cx - vl / 2) * k, (cy - vh / 2) * k, vl * k, vh * k, dx, 0, ECRAN_L, ECRAN_H);
    }
    function peindre() {
        ctx.fillStyle = rgb(melange(encre, [0, 0, 0], 0.5));
        ctx.fillRect(0, 0, ECRAN_L, ECRAN_H);
        if (vue.glisse) {
            const e = lisse(vue.glisse.t);
            const s = vue.glisse.sens;
            peindreVue(vue.glisse.ancienne, -s * e * (ECRAN_L + 24), vue.glisse.zoom, vue.glisse.pan);
            peindreVue(vue.img, s * (1 - e) * (ECRAN_L + 24), vue.zoom, vue.pan);
        } else if (vue.volet) {
            const e = lisse(vue.volet.t);
            peindreVue(vue.img, 0, vue.zoom, vue.pan);
            const y = e * ECRAN_H;
            ctx.save();
            ctx.beginPath();
            ctx.rect(0, y, ECRAN_L, ECRAN_H - y);
            ctx.clip();
            peindreVue(vue.volet.ancienne, 0, vue.zoom, vue.pan);
            ctx.restore();
            if (e > 0 && e < 1) {
                ctx.fillStyle = rgb(papierBlanc, 0.5 * Math.sin(Math.PI * e));
                ctx.fillRect(0, y - 1, ECRAN_L, 2);
            }
        } else {
            peindreVue(vue.img, 0, vue.zoom, vue.pan);
        }
        tEcran.needsUpdate = true;
    }

    /* ── État et boucle de rendu à la demande ── */
    const etat = { angle: (capture || reduit || coupee) ? 0 : ANGLE_ARRIVEE, vitesse: 0, elev: 0, vElev: 0, saisie: null };
    const anims = new Set();
    let visible = capture, ongletVisible = !document.hidden, boucle = false, fini = false, prete = false;
    let dernier = 0, ecranSale = true, invitee = capture || reduit || coupee;
    let tenu = !(capture || reduit || coupee), animArrivee = null;   // tenu : gardé de profil jusqu'à son quart de tour

    function animer(duree, pas, fin) {
        const a = { debut: performance.now(), duree: reduit ? 0 : duree, pas, fin };
        anims.add(a);
        if (a.duree === 0) { avancer(a, a.debut); } else reveiller();
        if (reduit && !boucle) rendre();
        return a;
    }
    function avancer(a, maintenant) {
        const t = a.duree ? Math.min(1, Math.max(0, (maintenant - a.debut) / a.duree)) : 1;
        a.pas(t);
        if (t >= 1) {
            anims.delete(a);
            if (a.fin) a.fin();
        }
    }

    function placerCamera() {
        const el = ELEVATION + etat.elev;
        camera.position.set(VISEE.x, VISEE.y + Math.sin(el) * DISTANCE, VISEE.z + Math.cos(el) * DISTANCE);
        camera.lookAt(VISEE);
    }
    let ombreAngle = NaN;
    let rendus = 0;                 // nombre d'images dessinées (contrôle d'atelier : rien au repos)
    function rendre() {
        rendus++;
        poste3d.rotation.y = ANGLE_REPOS + etat.angle;
        tReflet.offset.x = -0.12 + etat.angle * 0.55;
        if (ombreAngle !== poste3d.rotation.y) {
            ombreAngle = poste3d.rotation.y;
            renderer.shadowMap.needsUpdate = true;
        }
        Object.values(touches).forEach((t) => {
            t.groupe.position.y = BASE_T - 0.017 * t.enfonce + 0.004 * t.survol;
            t.mat.color.copy(t.base).offsetHSL(0, 0, 0.06 * t.survol - 0.05 * t.enfonce);
        });
        if (ecranSale) { peindre(); ecranSale = false; }
        placerCamera();
        renderer.render(scene, camera);
    }

    function enMouvement() {
        return anims.size > 0 || !!etat.saisie || (!tenu && (Math.abs(etat.angle) > 0.0004 || Math.abs(etat.vitesse) > 0.0004))
            || Math.abs(etat.elev) > 0.0004 || Math.abs(etat.vElev) > 0.0004;
    }
    function trame(maintenant) {
        const dt = Math.min(0.05, (maintenant - dernier) / 1000 || 0.016);
        dernier = maintenant;
        [...anims].forEach((a) => avancer(a, maintenant));
        if (!etat.saisie) {
            // ressort doux, presque amorti : l'ordinateur revient de trois quarts sans rebondir deux fois
            const k = 26, c = 2 * Math.sqrt(k) * 0.82;
            if (!tenu) {
                etat.vitesse += (-k * etat.angle - c * etat.vitesse) * dt;
                etat.angle += etat.vitesse * dt;
            }
            etat.vElev += (-k * etat.elev - c * etat.vElev) * dt;
            etat.elev += etat.vElev * dt;
            if (Math.abs(etat.angle) < 0.0004 && Math.abs(etat.vitesse) < 0.0004) etat.angle = etat.vitesse = 0;
            if (Math.abs(etat.elev) < 0.0004 && Math.abs(etat.vElev) < 0.0004) etat.elev = etat.vElev = 0;
        }
        rendre();
        if (!enMouvement()) arreterBoucle();
    }
    function reveiller() {
        if (fini || boucle || !prete || !visible || !ongletVisible) return;
        boucle = true;
        dernier = performance.now();
        renderer.setAnimationLoop(trame);
    }
    function arreterBoucle() {
        if (!boucle) return;
        boucle = false;
        renderer.setAnimationLoop(null);
    }

    /* ── Les actions ── */
    const nom = poste.querySelector('[data-poste-nom]');
    const teinteTexte = poste.querySelector('[data-poste-teinte]');
    const etiquette = poste.querySelector('.poste-etiquette');
    function annoncer(auto) {
        // un changement automatique ne s'annonce pas aux lecteurs d'écran : seuls ceux du visiteur le sont
        if (auto && etiquette) etiquette.setAttribute('aria-live', 'off');
        if (nom) nom.textContent = EXEMPLES[vue.ex].nom;
        if (teinteTexte) teinteTexte.textContent = TEINTES[vue.te].nom;
        if (auto && etiquette) setTimeout(() => etiquette.setAttribute('aria-live', 'polite'), 200);
    }
    function enfoncer(action) {
        const t = touches[action];
        if (!t) return;
        animer(70, (p) => { t.enfonce = Math.max(t.enfonce, sortir(p)); }, () => {
            animer(200, (p) => { t.enfonce = 1 - sortir(p); });
        });
    }
    function vers(zoom, pan, duree = 420) {
        const z0 = vue.zoom, p0 = vue.pan;
        animer(duree, (t) => {
            const e = sortir(t);
            vue.zoom = z0 + (zoom - z0) * e;
            vue.pan = p0 + (pan - p0) * e;
            ecranSale = true;
        });
    }
    let occupe = false;
    async function changerExemple(sens, auto = false) {
        if (occupe) return;
        occupe = true;
        const ex = (vue.ex + sens + EXEMPLES.length) % EXEMPLES.length;
        const im = await image(ex, vue.te);
        const ancienne = { ancienne: vue.img, zoom: vue.zoom, pan: vue.pan };
        vue.ex = ex;
        vue.img = im;
        vue.zoom = 1;
        vue.pan = 0;
        annoncer(auto);
        journal.push({ t: Math.round(performance.now()), quoi: auto ? 'glisse-auto' : 'glisse' });
        vue.glisse = { ...ancienne, sens, t: 0 };
        animer(640, (t) => { vue.glisse.t = t; ecranSale = true; }, () => { vue.glisse = null; ecranSale = true; occupe = false; });
        image((ex + sens + EXEMPLES.length) % EXEMPLES.length, vue.te);
    }
    async function changerTeinte() {
        if (occupe) return;
        occupe = true;
        const te = (vue.te + 1) % TEINTES.length;
        const im = await image(vue.ex, te);
        vue.volet = { ancienne: vue.img, t: 0 };
        vue.te = te;
        vue.img = im;
        annoncer();
        animer(560, (t) => { vue.volet.t = t; ecranSale = true; }, () => { vue.volet = null; ecranSale = true; occupe = false; });
    }
    function agir(action) {
        if (fini) return;
        arreterAuto();   // le visiteur a pris la main : plus rien d'automatique
        enfoncer(action);
        if (action === 'suivant' || action === 'ecran') changerExemple(1);
        else if (action === 'precedent') changerExemple(-1);
        else if (action === 'teinte') changerTeinte();
        else if (action === 'plus' || action === 'moins') {
            const i = ZOOMS.indexOf(ZOOMS.reduce((a, b) => (Math.abs(b - vue.zoom) < Math.abs(a - vue.zoom) ? b : a)));
            const z = ZOOMS[borne(i + (action === 'plus' ? 1 : -1), 0, ZOOMS.length - 1)];
            vers(z, z === 1 ? 0 : vue.pan);
        } else if (action === 'haut' || action === 'bas') {
            const z = vue.zoom < 1.05 ? ZOOMS[1] : vue.zoom;
            vers(z, borne(vue.pan + (action === 'bas' ? 1 : -1), -1, 1), 480);
        }
    }

    /* ── Geste du visiteur : glisser pour tourner, toucher une touche pour la presser ── */
    const raycaster = new THREE.Raycaster();
    const pointeur = new THREE.Vector2();
    function viser(e) {
        const r = canevas.getBoundingClientRect();
        pointeur.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
        raycaster.setFromCamera(pointeur, camera);
        const hit = raycaster.intersectObjects(zonesClic, false)[0];
        return hit ? hit.object.userData.action : null;
    }
    let survolee = null;
    function survoler(action) {
        if (action === survolee) return;
        if (survolee && touches[survolee]) { const t = touches[survolee]; animer(160, (p) => { t.survol = Math.min(t.survol, 1 - p); }); }
        survolee = action;
        if (action && touches[action]) { const t = touches[action]; animer(160, (p) => { t.survol = Math.max(t.survol, p); }); }
        zone.classList.toggle('poste-sur-touche', !!action);
    }
    function poser(e) {
        if (e.button !== 0 || etat.saisie) return;
        invitee = true;
        arreterAuto();
        if (tenu) {
            // la main reprend l'ordinateur là où il en est de son quart de tour
            if (animArrivee) { anims.delete(animArrivee); animArrivee = null; }
            tenu = false;
            etat.vitesse = 0;
        }
        const action = viser(e);
        if (action && action !== 'ecran') {
            e.preventDefault();
            agir(action);
            return;
        }
        etat.saisie = { id: e.pointerId, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, ecran: action === 'ecran', bouge: false, type: e.pointerType };
        if (!reduit) {
            zone.setPointerCapture(e.pointerId);
            zone.classList.add('poste-saisie');
        }
        reveiller();
    }
    function deplacer(e) {
        if (etat.saisie && e.pointerId === etat.saisie.id) {
            const dx = e.clientX - etat.saisie.x, dy = e.clientY - etat.saisie.y;
            etat.saisie.x = e.clientX;
            etat.saisie.y = e.clientY;
            if (Math.hypot(e.clientX - etat.saisie.x0, e.clientY - etat.saisie.y0) > 6) etat.saisie.bouge = true;
            if (reduit) return;
            const r = zone.getBoundingClientRect();
            // au-delà de la butée, le glisser résiste (élastique), jamais de demi-tour
            const resiste = (v, max) => (Math.abs(v) > max ? 0.25 : 1);
            etat.angle = borne(etat.angle + (dx / r.width) * 2.6 * resiste(etat.angle, ANGLE_MAX), -ANGLE_MAX - 0.15, ANGLE_MAX + 0.15);
            if (etat.saisie.type === 'mouse') etat.elev = borne(etat.elev + (dy / r.height) * 0.6, -ELEV_MAX, ELEV_MAX);
            etat.vitesse = 0;
            etat.vElev = 0;
            reveiller();
        } else if (e.pointerType === 'mouse') {
            survoler(viser(e));
        }
    }
    function lacher(e) {
        if (!etat.saisie || e.pointerId !== etat.saisie.id) return;
        const s = etat.saisie;
        etat.saisie = null;
        zone.classList.remove('poste-saisie');
        if (e.type === 'pointerup' && s.ecran && !s.bouge) agir('ecran');
        reveiller();
    }
    function quitter() { if (!etat.saisie) survoler(null); }

    /* ── Clavier et boutons pour lecteurs d'écran ── */
    const commandes = poste.querySelector('[data-poste-commandes]');
    function touche(e) {
        const carte = {
            ArrowLeft: 'precedent', ArrowRight: 'suivant', ArrowUp: 'haut', ArrowDown: 'bas',
            '+': 'plus', '=': 'plus', '-': 'moins', t: 'teinte', T: 'teinte',
        };
        const action = carte[e.key];
        if (!action || e.altKey || e.ctrlKey || e.metaKey) return;
        e.preventDefault();
        agir(action);
    }
    function auClic(e) {
        const b = e.target.closest('[data-poste-action]');
        if (b) agir(b.dataset.posteAction);
    }

    /* ── Taille, visibilité, préférences ── */
    function ajuster() {
        const l = capture ? 1600 : zone.clientWidth, h = capture ? 1400 : zone.clientHeight;
        if (!l || !h) return;
        VISEE.x = window.matchMedia('(min-width: 1000px)').matches ? VISEE_X_GRAND : 0.04;
        renderer.setSize(l, h, false);
        camera.aspect = l / h;
        camera.updateProjectionMatrix();
        if (!boucle && prete) rendre();
    }
    const redim = new ResizeObserver(ajuster);
    /* ── Invite et défilement automatique (jamais en mouvement réduit) ── */
    const journal = [];             // contrôle d'atelier : ce qui s'est joué, dans l'ordre
    const PAUSE_AUTO = 7000;
    let autoFini = reduit || capture || coupee, minuteur = 0, survolScene = false;
    function inviter() {
        // Une seule fois : l'ordinateur, posé de profil, se tourne vers nous et reste de face.
        journal.push({ t: Math.round(performance.now()), quoi: 'invite' });
        setTimeout(() => {
            if (!tenu || fini) return;
            const depart = etat.angle;
            const doux = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
            animArrivee = animer(1800, (t) => { etat.angle = depart * (1 - doux(t)); }, () => {
                animArrivee = null;
                tenu = false;
                etat.angle = etat.vitesse = 0;
            });
        }, 350);
        planifier();
    }
    function arreterAuto() {
        autoFini = true;
        clearTimeout(minuteur);
    }
    function planifier() {
        clearTimeout(minuteur);
        if (autoFini || fini || !visible || !ongletVisible || survolScene) return;
        minuteur = setTimeout(tourAuto, PAUSE_AUTO);
    }
    function tourAuto() {
        if (autoFini || fini || !visible || !ongletVisible || survolScene || occupe || etat.saisie) { planifier(); return; }
        // la touche ▶ s'enfonce d'abord, puis l'écran glisse : on comprend que c'est elle qui change les pages
        journal.push({ t: Math.round(performance.now()), quoi: 'appui-auto' });
        enfoncer('suivant');
        setTimeout(() => {
            if (autoFini || fini) return;
            changerExemple(1, true);
            planifier();
        }, 260);
    }
    function entrer(e) {
        if (e.pointerType !== 'mouse') return;
        survolScene = true;
        clearTimeout(minuteur);
    }
    function sortirScene(e) {
        quitter();
        if (e.pointerType !== 'mouse') return;
        survolScene = false;
        planifier();
    }
    const vueObs = new IntersectionObserver((entrees) => {
        entrees.forEach((en) => {
            visible = en.isIntersecting;
            if (!visible) { arreterBoucle(); clearTimeout(minuteur); return; }
            reveiller();
            if (!invitee && en.intersectionRatio >= 0.5) {
                invitee = true;
                inviter();
            } else if (invitee) planifier();
        });
    }, { threshold: [0, 0.5] });
    const surOnglet = () => {
        ongletVisible = !document.hidden;
        if (ongletVisible) { reveiller(); planifier(); } else { arreterBoucle(); clearTimeout(minuteur); }
    };
    const surAmbiance = new MutationObserver(() => { if (racineHtml.classList.contains('ambiance-coupee')) arreterAuto(); });
    const surMouvement = () => {
        reduit = mouvementReduit.matches;
        if (reduit) arreterAuto();
        if (reduit) { tenu = false; if (animArrivee) { anims.delete(animArrivee); animArrivee = null; } etat.angle = etat.vitesse = etat.elev = etat.vElev = 0; }
        rendre();
    };

    function arreter() {
        if (fini) return;
        fini = true;
        clearTimeout(minuteur);
        renderer.setAnimationLoop(null);
        redim.disconnect();
        vueObs.disconnect();
        surAmbiance.disconnect();
        document.removeEventListener('visibilitychange', surOnglet);
        mouvementReduit.removeEventListener('change', surMouvement);
        zone.removeEventListener('pointerdown', poser);
        zone.removeEventListener('pointermove', deplacer);
        zone.removeEventListener('pointerup', lacher);
        zone.removeEventListener('pointercancel', lacher);
        zone.removeEventListener('pointerleave', sortirScene);
        zone.removeEventListener('pointerenter', entrer);
        poste.removeEventListener('keydown', touche);
        poste.removeEventListener('click', auClic);
        poste.classList.remove('poste-est-3d');
        poste.removeAttribute('tabindex');
        if (commandes) commandes.hidden = true;
        jetables.forEach((o) => o.dispose());
        environnement.dispose();
        renderer.dispose();
        canevas.remove();
    }
    canevas.addEventListener('webglcontextlost', arreter, { once: true });

    // la police de la page arrive parfois après la construction : on regrave les touches avec elle
    if (document.fonts) document.fonts.ready.then(() => { if (fini) return; graver(); if (prete && !boucle) rendre(); });

    /* ── Première image ── */
    ajuster();
    placerCamera();
    image(0, 0).then((im) => {
        vue.img = im;
        ecranSale = true;
        const pret = renderer.compileAsync ? renderer.compileAsync(scene, camera) : Promise.resolve();
        return pret.catch(() => {});
    }).then(() => {
        if (fini) return;
        prete = true;
        rendre();
        if (capture) {
            poste.classList.add('poste-est-3d');
            poste.dataset.posteCapture = canevas.toDataURL('image/webp', 0.86);
            return;
        }
        poste.classList.add('poste-est-3d');
        poste.tabIndex = 0;
        if (commandes) commandes.hidden = false;
        zone.addEventListener('pointerdown', poser);
        zone.addEventListener('pointermove', deplacer);
        zone.addEventListener('pointerup', lacher);
        zone.addEventListener('pointercancel', lacher);
        zone.addEventListener('pointerleave', sortirScene);
        zone.addEventListener('pointerenter', entrer);
        poste.addEventListener('keydown', touche);
        poste.addEventListener('click', auClic);
        redim.observe(zone);
        vueObs.observe(zone);
        document.addEventListener('visibilitychange', surOnglet);
        mouvementReduit.addEventListener('change', surMouvement);
        surAmbiance.observe(racineHtml, { attributes: true, attributeFilter: ['class'] });
        if (/[?&]poste-test\b/.test(location.search)) {
            // mode d'atelier : le script de contrôle trouve où cliquer chaque touche à l'écran
            window.__poste = {
                ecranDe(action) {
                    const t = touches[action];
                    if (!t) return null;
                    const p = new THREE.Vector3(0, HAUT_T, 0);
                    t.groupe.localToWorld(p).project(camera);
                    const r = canevas.getBoundingClientRect();
                    return [r.left + (p.x + 1) / 2 * r.width, r.top + (1 - p.y) / 2 * r.height];
                },
                vue: () => ({ ex: vue.ex, te: vue.te, zoom: +vue.zoom.toFixed(2), pan: +vue.pan.toFixed(2) }),
                angle: () => +etat.angle.toFixed(3),
                boucle: () => boucle,
                rendus: () => rendus,
                journal: () => journal.slice(),
                autoFini: () => autoFini,
            };
        }
        // les autres écrans se chargent ensuite, sans gêner la page
        const suite = () => EXEMPLES.forEach((_, i) => image(i, 0));
        if ('requestIdleCallback' in window) requestIdleCallback(suite, { timeout: 3000 }); else setTimeout(suite, 1500);
    });

    return arreter;
}
