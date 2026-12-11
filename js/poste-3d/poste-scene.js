// poste-scene.js : le poste de démonstration en 3D (écran sur pied en métal brossé, clavier, tasse à expresso), posé sur
// le plateau de chêne dessiné en CSS (_source/ajouts-poste.css).
// Construit par le code. Les touches mises en valeur pilotent l'écran : exemple précédent / suivant, rapprocher,
// éloigner, déplacer la vue, changer la teinte. Rendu seulement pendant un geste, une transition ou un ressort.
import * as THREE from '../vendor/three/three.module.js';
import { RoomEnvironment } from '../vendor/three/addons/environments/RoomEnvironment.js';
import { construireExpresso } from './tasse-expresso.js';   // tasse à expresso posée sur le plateau

// Les textes que le script écrit, dans la langue de la page (français par défaut)
const ANGLAIS = /^en(-|$)/i.test(document.documentElement.lang || '');
// fichier : début du nom des images (assets/poste/ecrans/‹fichier›-‹teinte›.webp) ; seul l'écran WebExpresso a sa version anglaise
const EXEMPLES = [
    { id: 'webexpresso', nom: 'WebExpresso, votre site avant de le payer', en: 'WebExpresso, your website before you pay for it', fichierEn: 'webexpresso-en' },
    { id: 'grand-nom', nom: 'Le Grand Nom, pour un ébéniste', en: 'The Big Name, for a cabinetmaker' },
    { id: 'fenetre', nom: 'La Fenêtre, pour un vigneron', en: 'The Window, for a winegrower' },
    { id: 'deux-moities', nom: 'Deux moitiés, pour un torréfacteur', en: 'Two Halves, for a coffee roaster' },
    { id: 'arche', nom: 'L’Arche, pour un traiteur', en: 'The Arch, for a caterer' },
    { id: 'colonnes', nom: 'Les Colonnes, pour un caviste', en: 'The Columns, for a wine shop' },
    { id: 'plan-et-piece', nom: 'Plan et pièce, pour un menuisier', en: 'Plan and Piece, for a joiner' },
].map((e) => ({ id: e.id, nom: ANGLAIS ? e.en : e.nom, fichier: (ANGLAIS && e.fichierEn) || e.id }));
const TEINTES = [
    { id: 'maquette', nom: 'teinte d’origine', en: 'original colours' },
    { id: 'cobalt', nom: 'teinte cobalt', en: 'cobalt colours' },
    { id: 'foret', nom: 'teinte forêt', en: 'forest colours' },
].map((t) => ({ id: t.id, nom: ANGLAIS ? t.en : t.nom }));
const ZOOMS = [1, 1.3, 1.65];

// L'écran seul bouge, sur son pied ; le clavier reste posé. Tangage positif = tête baissée.
const DEG = Math.PI / 180;
const BASCULE_ARRIVEE = 15 * DEG;                          // au lancement : baissé de 15°, il se relève une fois
const SURVOL_LACET = 5 * DEG, SURVOL_TANGAGE = 4 * DEG;    // il suit un peu la souris qui le survole
const LACET_MAX = 45 * DEG;                                // maintien appuyé : de côté
const BAISSE_MAX = 20 * DEG, LEVE_MAX = 10 * DEG;          // vers le bas (au-delà, il toucherait son bras), vers le haut
const ELEVATION = 0.30;          // la caméra regarde le bureau d'un peu au-dessus (23°)
let DISTANCE = 5.1;              // téléphone et tablette ; recalculée dans ajuster()
const VISEE = new THREE.Vector3(0, 0.76, 0.06);
const VISEE_X_GRAND = 0;         // poste exactement au centre
const ECRAN_L = 1024, ECRAN_H = 640;
// Téléphone : l'écran remplit presque toute la largeur et la scène descend aussi bas que l'écran le permet
// (ajouts-poste.css). Le cadrage se règle sur la LARGEUR et reste calé en haut : une scène plus haute montre
// seulement plus de plateau vers le bas.
const TELEPHONE = '(max-width: 639.98px)';
const TELEPHONE_HAUT = '(max-width: 639.98px) and (max-aspect-ratio: 6/11) and (min-height: 700px)';   // même condition dans le CSS et le HTML
const FORMAT_TELEPHONE = 0.92;    // largeur / hauteur du plein cadre de la caméra
const FORMAT_IMAGE_TEL = 0.625;   // image d'attente : aussi haute que la plus haute scène (160vw), rognée par le bas
// écran haut : le bureau est vu un peu plus du dessus, le clavier avance et la tasse aussi
const CADRE_BAS = { distance: 4.79, visee: 0.84, elevation: 0.30, clavierZ: 0.02, echelle: 1.13, tasseZ: -0.52 };
const CADRE_HAUT = { distance: 4.85, visee: 0.893, elevation: 0.44, clavierZ: 0.5, echelle: 1.08, tasseZ: -0.25 };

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
    // tasse seule, à la vraie taille de la scène et deux fois plus fine : la tasse de l'image d'attente (grand écran)
    const captureTasse = capture && !!options.captureTasse;
    const zone = poste.querySelector('[data-poste-scene]');
    if (!zone || poste.dataset.posteLance) return null;
    poste.dataset.posteLance = '1';
    // « Arrêter les animations » (pied de page, js/site.js) : ni arrivée, ni défilement automatique
    const racineHtml = document.documentElement;
    const coupee = racineHtml.classList.contains('ambiance-coupee') && !capture;

    const mouvementReduit = window.matchMedia('(prefers-reduced-motion: reduce)');
    let reduit = mouvementReduit.matches && !capture;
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
    renderer.setPixelRatio(captureTasse ? 2 : capture ? 1 : Math.min(window.devicePixelRatio || 1, auDoigt ? 1.5 : 2));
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

    const poste3d = new THREE.Group();     // l'écran et le clavier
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
    const CLAVIER_X = 0, CLAVIER_Z = 0.095, CLAVIER_ECHELLE = 1.25;

    /* L'écran */
    const BASE_Z = -0.19, BASE_E = 0.026;
    const moniteur = new THREE.Group();    // pivote de côté autour du centre de son socle
    moniteur.position.set(0, 0, -0.36 + BASE_Z);
    poste3d.add(moniteur);
    const ecranG = new THREE.Group();
    ecranG.position.set(0, 0, -BASE_Z);
    moniteur.add(ecranG);
    const BAS = 0.5, L_E = 1.6, H_E = 1.0, MENTON = 0.11, BORD = 0.055;
    const LO = L_E + 2 * BORD, HO = H_E + MENTON + BORD;
    const yCentre = BAS + HO / 2, yEcran = BAS + MENTON + H_E / 2;
    // la dalle bascule autour de la charnière : un groupe posé sur son axe, puis le repère ramené à celui du pied
    const rotule = new THREE.Vector3(0, yCentre - 0.07, -0.205);
    const tete = new THREE.Group();
    tete.position.copy(rotule);
    ecranG.add(tete);
    const panneau = new THREE.Group();
    panneau.position.copy(rotule).negate();
    tete.add(panneau);
    const facade = maille(boite(LO, HO, 0.07, 0.05, 0.016), matiere.coque, panneau);
    facade.position.set(0, yCentre, 0);
    const dos = maille(boite(1.24, 0.78, 0.13, 0.16, 0.055, 5), matiere.coque, panneau);
    dos.position.set(0, yCentre - 0.02, -0.085);
    const cadreNoir = maille(new THREE.PlaneGeometry(L_E + 0.03, H_E + 0.03), matiere.noir, panneau, false, false);
    cadreNoir.position.set(0, yEcran, 0.0352);
    const voyant = maille(new THREE.CircleGeometry(0.011, 20), matiere.voyant, panneau, false, false);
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
    const ecran = maille(new THREE.PlaneGeometry(L_E, H_E), vitre, panneau, false, false);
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
    })), panneau, false, false);
    reflet.position.set(0, yEcran, 0.0362);
    reflet.renderOrder = 2;

    // Le pied : une base plate et fine, un bras plat incliné, une charnière au dos de l'écran, tout en métal brossé
    const base = maille(pave(0.66, 0.4, BASE_E, 0.1, 0.009, 3), matiere.pied, ecranG);
    base.position.z = BASE_Z;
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
    const platine = maille(boite(0.3, 0.26, 0.022, 0.05, 0.007), matiere.coque, panneau);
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
    clavier.scale.setScalar(CLAVIER_ECHELLE);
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
    facade.userData.action = dos.userData.action = 'cadre';
    zonesClic.push(ecran, facade, dos);

    /* La tasse à expresso posée dans un coin du comptoir (porcelaine espresso/ivoire, crème tigrée brillante, cuillère) */
    const expresso = construireExpresso(poste, nuit, matiere.pied);
    expresso.disposables.forEach((o) => garder(o));
    const tasseCoin = expresso.groupe;
    tasseCoin.rotation.y = -0.34;   // anse vers la droite-avant, cuillère bien lisible sur la soucoupe
    poste3d.add(tasseCoin);

    /* Lumières */
    const principale = new THREE.DirectionalLight(couleur(papierBlanc), 2.8);
    principale.position.set(-3.2, 5.2, 3.6);
    principale.target.position.set(0, 0.4, 0);
    principale.castShadow = true;
    const tailleOmbre = auDoigt ? 1024 : 2048;
    principale.shadow.mapSize.set(tailleOmbre, tailleOmbre);
    const oc = principale.shadow.camera;
    oc.left = -3.0; oc.right = 3.0; oc.top = 2.4; oc.bottom = -2.4; oc.near = 2; oc.far = 13;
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
        const cle = `${EXEMPLES[ex].fichier}-${TEINTES[te].id}`;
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
    // capture comprise : l'image d'attente montre l'écran baissé, la 3D prend le relais sans saut
    const etat = { lacet: 0, vLacet: 0, tang: (reduit || coupee) ? 0 : BASCULE_ARRIVEE, vTang: 0, cibleLacet: 0, cibleTang: 0, saisie: null };
    const anims = new Set();
    let visible = capture, ongletVisible = !document.hidden, boucle = false, fini = false, prete = false;
    let dernier = 0, ecranSale = true, invitee = capture || reduit || coupee;
    let tenu = !(capture || reduit || coupee), animArrivee = null;   // tenu : gardé baissé jusqu'à ce qu'il se relève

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

    let elevation = ELEVATION, cadreTel = null, largeurCadre = 0;
    function placerCamera() {
        const el = elevation;
        camera.position.set(VISEE.x, VISEE.y + Math.sin(el) * DISTANCE, VISEE.z + Math.cos(el) * DISTANCE);
        camera.lookAt(VISEE);
    }
    let ombrePose = '';
    let rendus = 0;                 // nombre d'images dessinées (contrôle d'atelier : rien au repos)
    function rendre() {
        rendus++;
        moniteur.rotation.y = etat.lacet;
        tete.rotation.x = etat.tang;
        tReflet.offset.x = -0.12 + etat.lacet * 0.55 + etat.tang * 0.4;
        const pose = etat.lacet + ' ' + etat.tang;
        if (ombrePose !== pose) {
            ombrePose = pose;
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

    const loin = (v, cible, vitesse) => Math.abs(v - cible) > 0.0004 || Math.abs(vitesse) > 0.0004;
    function enMouvement() {
        return anims.size > 0 || !!etat.saisie || (!tenu && (loin(etat.lacet, etat.cibleLacet, etat.vLacet)
            || loin(etat.tang, etat.cibleTang, etat.vTang)));
    }
    function trame(maintenant) {
        const dt = Math.min(0.05, (maintenant - dernier) / 1000 || 0.016);
        dernier = maintenant;
        [...anims].forEach((a) => avancer(a, maintenant));
        if (!etat.saisie && !tenu) {
            // ressort doux, presque amorti : l'écran revient sans rebondir deux fois
            const k = 26, c = 2 * Math.sqrt(k) * 0.82;
            etat.vLacet += (-k * (etat.lacet - etat.cibleLacet) - c * etat.vLacet) * dt;
            etat.lacet += etat.vLacet * dt;
            etat.vTang += (-k * (etat.tang - etat.cibleTang) - c * etat.vTang) * dt;
            etat.tang += etat.vTang * dt;
            if (!loin(etat.lacet, etat.cibleLacet, etat.vLacet)) { etat.lacet = etat.cibleLacet; etat.vLacet = 0; }
            if (!loin(etat.tang, etat.cibleTang, etat.vTang)) { etat.tang = etat.cibleTang; etat.vTang = 0; }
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
    async function changerTeinte(auto = false) {
        if (occupe) return;
        occupe = true;
        const te = (vue.te + 1) % TEINTES.length;
        const im = await image(vue.ex, te);
        vue.volet = { ancienne: vue.img, t: 0 };
        vue.te = te;
        vue.img = im;
        annoncer(auto);
        journal.push({ t: Math.round(performance.now()), quoi: auto ? 'teinte-auto' : 'teinte' });
        animer(560, (t) => { vue.volet.t = t; ecranSale = true; }, () => { vue.volet = null; ecranSale = true; occupe = false; });
    }
    function agir(action) {
        if (fini) return;
        if (FLECHES.has(action)) arreterAuto();   // il se déplace lui-même avec les flèches : plus rien d'automatique
        else planifier();                         // autre geste : le défilement reprend, 4 s plus tard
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

    /* ── Geste du visiteur : survoler l'écran le fait suivre un peu, maintenir appuyé le déplace, une touche se presse ── */
    const raycaster = new THREE.Raycaster();
    const pointeur = new THREE.Vector2();
    const point = new THREE.Vector3();      // dernier endroit visé
    function viser(e) {
        const r = canevas.getBoundingClientRect();
        pointeur.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
        scene.updateMatrixWorld();
        raycaster.setFromCamera(pointeur, camera);
        const hit = raycaster.intersectObjects(zonesClic, false)[0];
        if (hit) point.copy(hit.point);
        return hit ? hit.object.userData.action : null;
    }
    const surMoniteur = (action) => action === 'ecran' || action === 'cadre';
    function suivre(nx, ny) {
        if (etat.cibleLacet === nx * SURVOL_LACET && etat.cibleTang === -ny * SURVOL_TANGAGE) return;
        etat.cibleLacet = nx * SURVOL_LACET;
        etat.cibleTang = -ny * SURVOL_TANGAGE;
        reveiller();
    }
    let survolee = null;
    function survoler(action) {
        if (action === survolee) return;
        if (survolee && touches[survolee]) { const t = touches[survolee]; animer(160, (p) => { t.survol = Math.min(t.survol, 1 - p); }); }
        survolee = action;
        if (action && touches[action]) { const t = touches[action]; animer(160, (p) => { t.survol = Math.max(t.survol, p); }); }
        zone.classList.toggle('poste-sur-touche', !!touches[action]);
        zone.classList.toggle('poste-sur-ecran', surMoniteur(action));
    }
    let appuiLong = 0;
    function poser(e) {
        if (e.button !== 0 || etat.saisie) return;
        invitee = true;
        const action = viser(e);
        if (!action) return;
        if (tenu) {
            // la main reprend l'écran là où il en est de son relèvement
            if (animArrivee) { anims.delete(animArrivee); animArrivee = null; }
            tenu = false;
            etat.vTang = 0;
        }
        if (!surMoniteur(action)) {
            e.preventDefault();
            agir(action);
            return;
        }
        etat.saisie = {
            id: e.pointerId, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t0: performance.now(),
            ecran: action === 'ecran', bouge: false, type: e.pointerType, libre: e.pointerType !== 'touch',
        };
        // au doigt, un glissement vertical fait défiler la page ; après un appui maintenu, l'écran suit dans tous les sens
        if (e.pointerType === 'touch') appuiLong = setTimeout(() => { if (etat.saisie) etat.saisie.libre = true; }, 300);
        else e.preventDefault();
        if (!reduit) {
            zone.setPointerCapture(e.pointerId);
            zone.classList.add('poste-saisie');
        }
        reveiller();
    }
    function deplacer(e) {
        if (etat.saisie && e.pointerId === etat.saisie.id) {
            const s = etat.saisie;
            const dx = e.clientX - s.x, dy = e.clientY - s.y;
            s.x = e.clientX;
            s.y = e.clientY;
            if (Math.hypot(e.clientX - s.x0, e.clientY - s.y0) > 6) s.bouge = true;
            if (reduit) return;
            etat.lacet = borne(etat.lacet + dx * 0.005, -LACET_MAX, LACET_MAX);
            if (s.libre) etat.tang = borne(etat.tang + dy * 0.004, -LEVE_MAX, BAISSE_MAX);
            etat.vLacet = etat.vTang = 0;
            reveiller();
        } else if (e.pointerType === 'mouse') {
            const action = viser(e);
            survoler(action);
            if (!reduit && !tenu && surMoniteur(action)) suivre(borne(point.x / (LO / 2), -1, 1), borne((point.y - yCentre) / (HO / 2), -1, 1));
            else suivre(0, 0);
        }
    }
    function lacher(e) {
        if (!etat.saisie || e.pointerId !== etat.saisie.id) return;
        const s = etat.saisie;
        etat.saisie = null;
        clearTimeout(appuiLong);
        zone.classList.remove('poste-saisie');
        etat.cibleLacet = etat.cibleTang = 0;
        // un clic bref change d'exemple ; un appui maintenu tient l'écran et arrête le défilement automatique
        const bref = !s.bouge && performance.now() - s.t0 < 450;
        if (e.type === 'pointerup' && s.ecran && bref) agir('ecran');
        else if (!bref && s.libre) arreterAuto();   // au doigt, un simple glissement fait défiler la page : il ne compte pas
        reveiller();
    }
    function quitter() { if (!etat.saisie) { survoler(null); suivre(0, 0); } }
    function retenirDefilement(e) { if (etat.saisie && etat.saisie.libre && !reduit && e.cancelable) e.preventDefault(); }
    function sansMenu(e) { if (etat.saisie && etat.saisie.type === 'touch') e.preventDefault(); }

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
    // La tasse fait face aux boutons : à droite, sur l'axe de la colonne, à leur hauteur. Le point voulu à l'écran
    // est reporté sur le plateau, et la taille se règle sur la place laissée par le clavier.
    function placerTasse(l, h, grand) {
        const camY = VISEE.y + Math.sin(elevation) * DISTANCE;
        const camZ = VISEE.z + Math.cos(elevation) * DISTANCE;
        const tan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
        if (!grand) {
            const z = cadreTel ? cadreTel.tasseZ : -0.52;
            const prof = camY * Math.sin(elevation) + (camZ - z) * Math.cos(elevation);
            const demiL = prof * tan * (l / h);
            tasseCoin.scale.setScalar(0.36);
            tasseCoin.position.set(Math.min(demiL - expresso.rayonSoucoupe * 0.36 - 0.08, 0.76), 0, z);
            return;
        }
        camera.updateMatrixWorld();
        const axe = l / 2 - (l / 2 - h * 0.383) / 2;          // distance du centre de la page à l'axe de la colonne de droite
        const rayon = new THREE.Vector3(axe / (l / 2), 1 - 2 * 0.845, 0.5).unproject(camera).sub(camera.position).normalize();
        const ici = camera.position.clone().addScaledVector(rayon, -camera.position.y / rayon.y);
        const prof = camera.position.distanceTo(ici);
        const parMetre = h / (2 * prof * tan);                // pixels par mètre à cette profondeur
        const place = Math.min(axe - h * 0.43, l / 2 - axe) - 14;   // du centre voulu au clavier ou au bord
        const echelle = Math.min(0.58, place / (expresso.rayonSoucoupe * 1.2 * parMetre));
        tasseCoin.scale.setScalar(echelle);
        tasseCoin.position.set(ici.x - expresso.rayonSoucoupe * echelle * 0.12, 0, ici.z);   // anse et cuillère débordent à droite
    }
    function ajuster() {
        const grand = window.matchMedia('(min-width: 1000px)').matches;
        const tel = window.matchMedia(TELEPHONE).matches;
        const hCapture = tel ? Math.round(1600 / FORMAT_IMAGE_TEL) : 1400;
        const l = capture && !captureTasse ? 1600 : zone.clientWidth, h = capture && !captureTasse ? hCapture : zone.clientHeight;
        if (!l || !h) return;
        VISEE.x = grand ? VISEE_X_GRAND : 0;
        // le cadrage du téléphone est choisi à l'ouverture et quand la largeur change : la barre du navigateur
        // qui se replie pendant le défilement ne fait rien bouger
        const largeur = zone.clientWidth;
        const section = zone.closest('.poste');   // le CSS suit le choix fait ici (data-cadre)
        if (!tel) { cadreTel = null; largeurCadre = 0; delete section.dataset.cadre; }
        else if (largeur !== largeurCadre) {
            largeurCadre = largeur;
            const haut = window.matchMedia(TELEPHONE_HAUT).matches;
            cadreTel = haut ? CADRE_HAUT : CADRE_BAS;
            section.dataset.cadre = haut ? 'haut' : 'bas';
        }
        const c = cadreTel;
        DISTANCE = grand ? 5.65 : c ? c.distance : 5.1;   // dès 1000 px, écran et clavier réduits de 10 %
        VISEE.y = grand ? 0.72 : c ? c.visee : 0.76;
        elevation = c ? c.elevation : ELEVATION;
        clavier.position.z = grand ? 0.28 : c ? c.clavierZ : CLAVIER_Z;   // dès 1000 px, le clavier descend un peu
        clavier.scale.setScalar(c ? c.echelle : CLAVIER_ECHELLE);   // téléphone : à peine plus large que l'écran, rien de coupé
        renderer.shadowMap.needsUpdate = true;
        placerCamera();
        renderer.setSize(l, h, false);
        // téléphone : le plein cadre suit la largeur, et la vue le prolonge vers le bas
        const hCadre = c ? l / FORMAT_TELEPHONE : h;
        camera.aspect = l / hCadre;
        if (c) camera.setViewOffset(l, hCadre, 0, 0, l, h);
        else camera.clearViewOffset();
        camera.updateProjectionMatrix();
        placerTasse(l, hCadre, grand && (!capture || captureTasse));
        // sur grand écran la place de la tasse dépend de la largeur : l'image d'attente la reçoit à part (secours-tasse.webp) ;
        // en dessous de 1000 px la scène garde ses proportions et la tasse est dans l'image
        tasseCoin.visible = !capture || captureTasse || !grand;
        if (!boucle && prete) rendre();
    }
    const redim = new ResizeObserver(ajuster);
    /* ── Invite et défilement automatique (jamais en mouvement réduit) ── */
    const journal = [];             // contrôle d'atelier : ce qui s'est joué, dans l'ordre
    const PREMIER_AUTO = 7000;   // le premier changement, 7 s après l'ouverture de la page
    const PAUSE_AUTO = 4000;     // puis un toutes les 4 s
    const FLECHES = new Set(['precedent', 'suivant', 'haut', 'bas']);
    let autoFini = reduit || capture || coupee, minuteur = 0, tourTeinte = false;   // tourTeinte : le prochain tour change la teinte
    function inviter() {
        // Une seule fois : l'écran, baissé de 15°, se relève vers nous et reste droit.
        journal.push({ t: Math.round(performance.now()), quoi: 'invite' });
        setTimeout(() => {
            if (!tenu || fini) return;
            const depart = etat.tang;
            const doux = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
            animArrivee = animer(1800, (t) => { etat.tang = depart * (1 - doux(t)); }, () => {
                animArrivee = null;
                tenu = false;
                etat.tang = etat.vTang = 0;
            });
        }, 0);   // l'image d'attente le montrait déjà baissé : il se relève dès que la 3D est là
        planifier(Math.max(1000, PREMIER_AUTO - performance.now()));
    }
    function arreterAuto() {
        autoFini = true;
        clearTimeout(minuteur);
    }
    function planifier(delai = PAUSE_AUTO) {
        clearTimeout(minuteur);
        if (autoFini || fini || !visible || !ongletVisible) return;
        minuteur = setTimeout(tourAuto, delai);
    }
    function tourAuto() {
        if (autoFini || fini || !visible || !ongletVisible || occupe || etat.saisie) { planifier(300); return; }
        // en alternance : la touche ▶ s'enfonce et l'écran glisse, puis la touche des teintes s'enfonce et l'écran
        // change de teinte ; la touche part d'abord, pour qu'on comprenne que c'est elle qui fait le changement
        const teinte = tourTeinte;
        tourTeinte = !tourTeinte;
        journal.push({ t: Math.round(performance.now()), quoi: 'appui-auto' });
        enfoncer(teinte ? 'teinte' : 'suivant');
        setTimeout(() => {
            if (autoFini || fini) return;
            if (teinte) changerTeinte(true); else changerExemple(1, true);
            planifier();
        }, 260);
    }
    function sortirScene() { quitter(); }   // le survol ne suspend plus le défilement automatique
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
    const surMouvement = () => {
        reduit = mouvementReduit.matches;
        if (reduit) arreterAuto();
        if (reduit) { tenu = false; if (animArrivee) { anims.delete(animArrivee); animArrivee = null; } etat.lacet = etat.vLacet = etat.tang = etat.vTang = etat.cibleLacet = etat.cibleTang = 0; }
        rendre();
    };
    const surAmbiance = new MutationObserver(() => { if (racineHtml.classList.contains('ambiance-coupee')) arreterAuto(); });

    function arreter() {
        if (fini) return;
        fini = true;
        clearTimeout(minuteur);
        clearTimeout(appuiLong);
        renderer.setAnimationLoop(null);
        redim.disconnect();
        vueObs.disconnect();
        document.removeEventListener('visibilitychange', surOnglet);
        mouvementReduit.removeEventListener('change', surMouvement);
        surAmbiance.disconnect();
        zone.removeEventListener('pointerdown', poser);
        zone.removeEventListener('pointermove', deplacer);
        zone.removeEventListener('pointerup', lacher);
        zone.removeEventListener('pointercancel', lacher);
        zone.removeEventListener('pointerleave', sortirScene);
        zone.removeEventListener('touchmove', retenirDefilement);
        zone.removeEventListener('contextmenu', sansMenu);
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

    // cadre de la tasse à l'écran (px dans la scène : gauche, haut, droite, bas, puis largeur et hauteur de la scène) ;
    // sert à caler la tasse de l'image d'attente (« secours-tasse » dans _source/ajouts-poste.css)
    function cadreTasse() {
        const b = new THREE.Box3().setFromObject(tasseCoin), r = canevas.getBoundingClientRect();
        const xs = [], ys = [];
        for (const x of [b.min.x, b.max.x]) for (const y of [b.min.y, b.max.y]) for (const z of [b.min.z, b.max.z]) {
            const q = new THREE.Vector3(x, y, z).project(camera);
            xs.push((q.x + 1) / 2 * r.width); ys.push((1 - q.y) / 2 * r.height);
        }
        return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys), r.width, r.height];
    }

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
        if (captureTasse) scene.traverse((o) => { if (o.isMesh) { let p = o; while (p && p !== tasseCoin) p = p.parent; o.visible = !!p; } });
        rendre();
        if (capture) {
            if (captureTasse) poste.dataset.posteTasse = JSON.stringify(cadreTasse());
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
        zone.addEventListener('touchmove', retenirDefilement, { passive: false });
        zone.addEventListener('contextmenu', sansMenu);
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
                angle: () => +etat.lacet.toFixed(3),
                tangage: () => +etat.tang.toFixed(3),
                boucle: () => boucle,
                rendus: () => rendus,
                journal: () => journal.slice(),
                autoFini: () => autoFini,
                tasse: cadreTasse,
            };
        }
        // les autres écrans se chargent ensuite, sans gêner la page
        const suite = () => EXEMPLES.forEach((_, i) => image(i, 0));
        if ('requestIdleCallback' in window) requestIdleCallback(suite, { timeout: 3000 }); else setTimeout(suite, 1500);
    });

    return arreter;
}
