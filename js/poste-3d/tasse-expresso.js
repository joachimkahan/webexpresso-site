// tasse-expresso.js : tasse à expresso italienne du poste de l'accueil (émail espresso, intérieur blanc,
// soucoupe bordée, cuillère), finement détaillée : profils à lèvre arrondie et pied détaillé, soucoupe à
// gorge et pied annulaire, émail avec micro-relief « peau d'orange » et bords amincis plus clairs, vraie crème
// d'expresso (bord foncé, tigrures en spirale, bulles, ménisque), cuillère galbée à cuilleron creux posée sur l'aile.
// Unité : le décimètre (tasse ~6,2 cm de haut, soucoupe ~12,6 cm de large). Zéro boucle d'animation au repos.
import * as THREE from '../vendor/three/three.module.js';

/* ── Réglages de la variante (seul bloc qui change entre v2 et v3) ── */
const CFG = {
    segments: 120,   // 192 au départ : invisible à la taille affichée, et la tasse arrivait plus tard
    // couleurs : lues sur la page quand c'est possible, sinon valeurs par défaut (sRGB 0-255)
    couleurs(j, melange) {
        const espresso = melange(j('--email-espresso', '#3a2418'), [78, 48, 32], 0.36);
        const blanc = melange(j('--papier-blanc', '#fcfaf5'), [255, 253, 248], 0.55);
        return {
            ext: espresso, int: blanc, sou: melange(blanc, [240, 230, 208], 0.55), terre: j('--argile', '#9c826b'),
            levre: [0.95, 0.9, 0.84],          // fraction de « blanc » qui affleure sur le bord aminci (émail fonce)
            filet: [0.30, 0.25, 0.22],        // multiplicateur du filet de bord de soucoupe
            filetForce: 0.78,
            levreInt: null,
        };
    },
    mouchete: null,
    // silhouette de la tasse
    forme: {
        pied: 0.226, lipR: 0.026, lipY: 0.585,
        c1: [0.285, 0.14], c2: [0.322, 0.30], fin: [0.348, 0.585],
        intC1: [0.285, 0.36], intC2: [0.242, 0.155], fond: [0.115, 0.118],
        anseR: 0.029, anseL: 1.42,
    },
    peau: 0.035,           // force du micro-relief de l'émail extérieur
};

const SEGMENTS = CFG.segments;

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
const rgba = (o, a) => `rgba(${o[0]},${o[1]},${o[2]},${a})`;
const melange = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
const couleurO = (o) => new THREE.Color().setRGB(o[0] / 255, o[1] / 255, o[2] / 255, THREE.SRGBColorSpace);

function hasard(graine) {
    let s = graine >>> 0;
    return () => {
        s = (s * 1664525 + 1013904223) >>> 0;
        return s / 4294967296;
    };
}
function toile(l, h) {
    const c = document.createElement('canvas');
    c.width = l;
    c.height = h;
    return c;
}
const lisse = (a, b, x) => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
};
const borne = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));

/* ── Bruit de valeur périodique en x (pour des textures sans couture) ── */
function hache(ix, iy, s) {
    let n = (Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(s, 1442695041)) | 0;
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}
function bruit(x, y, px, py, s) {
    const ix = Math.floor(x), iy = Math.floor(y);
    const fx = x - ix, fy = y - iy;
    const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
    const m = (v, p) => (p ? ((v % p) + p) % p : v);
    const x0 = m(ix, px), x1 = m(ix + 1, px), y0 = m(iy, py), y1 = m(iy + 1, py);
    const a = hache(x0, y0, s), b = hache(x1, y0, s), c = hache(x0, y1, s), d = hache(x1, y1, s);
    return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

/* ── Profils : sections assemblées à nombre de points choisi (lèvre et pied bien définis) ── */
const V = (x, y) => new THREE.Vector2(x, y);
const ligne = (a, b) => { const p = new THREE.Path(); p.moveTo(...a); p.lineTo(...b); return p; };
const quad = (a, c, b) => { const p = new THREE.Path(); p.moveTo(...a); p.quadraticCurveTo(...c, ...b); return p; };
const cubique = (a, c1, c2, b) => { const p = new THREE.Path(); p.moveTo(...a); p.bezierCurveTo(...c1, ...c2, ...b); return p; };
const arc = (cx, cy, r, a0, a1) => {
    const p = new THREE.Path();
    p.moveTo(cx + Math.cos(a0) * r, cy + Math.sin(a0) * r);
    p.absarc(cx, cy, r, a0, a1, false);
    return p;
};
function assembler(sections) {
    const pts = [];
    for (const [chemin, n] of sections) {
        const s = chemin.getSpacedPoints(n);
        s.forEach((p, i) => {
            if (i === 0 && pts.length) return;
            pts.push(V(Math.max(p.x, 0), p.y));
        });
    }
    return pts;
}

function rayonProfil(profil, y) {
    for (let i = 0; i < profil.length - 1; i++) {
        const a = profil[i], b = profil[i + 1];
        if ((a.y - y) * (b.y - y) <= 0) return a.x + (b.x - a.x) * ((y - a.y) / (b.y - a.y || 1));
    }
    return 0.28;
}
// hauteur de la face supérieure d'un profil de soucoupe à un rayon donné
function hauteurDessus(profil, r) {
    let h = 0;
    for (let i = 0; i < profil.length - 1; i++) {
        const a = profil[i], b = profil[i + 1];
        if ((a.x - r) * (b.x - r) <= 0 && a.x !== b.x) h = Math.max(h, a.y + (b.y - a.y) * ((r - a.x) / (b.x - a.x)));
    }
    return h;
}

/* ── Relief d'émail « peau d'orange » très fin, périodique (normal map 1024) ── */
function textureNormalEmail() {
    const L = 512, H = 256;   // la tasse fait ~250 px à l'écran : plus fin ne se voit pas et retardait son arrivée
    const h = new Float32Array(L * H);
    for (let y = 0; y < H; y++) {
        for (let x = 0; x < L; x++) {
            const u = x / L, v = y / H;
            h[y * L + x] = bruit(u * 28, v * 14, 28, 14, 3) * 0.5 + bruit(u * 64, v * 32, 64, 32, 7) * 0.32
                + bruit(u * 150, v * 75, 150, 75, 11) * 0.18;
        }
    }
    const c = toile(L, H);
    const ctx = c.getContext('2d');
    const img = ctx.createImageData(L, H);
    const force = 1.3;   // moitié de 2.6 : la pente se mesure entre points deux fois plus espacés
    for (let y = 0; y < H; y++) {
        for (let x = 0; x < L; x++) {
            const g = h[y * L + ((x + L - 1) % L)], d = h[y * L + ((x + 1) % L)];
            const ht = h[((y + H - 1) % H) * L + x], bs = h[((y + 1) % H) * L + x];
            const nx = (g - d) * force, ny = (bs - ht) * force, nz = 1;
            const n = Math.hypot(nx, ny, nz);
            const i = (y * L + x) * 4;
            img.data[i] = (nx / n * 0.5 + 0.5) * 255;
            img.data[i + 1] = (ny / n * 0.5 + 0.5) * 255;
            img.data[i + 2] = (nz / n * 0.5 + 0.5) * 255;
            img.data[i + 3] = 255;
        }
    }
    ctx.putImageData(img, 0, 0);
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
    return t;
}

/* ── Émail moucheté (grès) : légère variation de ton, flammés et mouchetures de fer ── */
function textureMouchetee(p) {
    const L = 1024, H = 512;
    const alea = hasard(77);
    const c = toile(L, H);
    const ctx = c.getContext('2d');
    const img = ctx.createImageData(L, H);
    for (let y = 0; y < H; y++) {
        for (let x = 0; x < L; x++) {
            const u = x / L, v = y / H;
            const n = bruit(u * 6, v * 4, 6, 4, 5) * 0.55 + bruit(u * 18, v * 12, 18, 12, 9) * 0.3 + bruit(u * 52, v * 34, 52, 34, 2) * 0.15;
            const k = 0.9 + (n - 0.5) * p.variation;
            const i = (y * L + x) * 4;
            img.data[i] = img.data[i + 1] = img.data[i + 2] = Math.min(255, k * 255);
            img.data[i + 3] = 255;
        }
    }
    ctx.putImageData(img, 0, 0);
    for (let k = 0; k < p.nombre; k++) {
        const x = alea() * L, y = alea() * H;
        const r = 0.5 + Math.pow(alea(), 2.2) * p.taille;
        const fonce = 0.28 + alea() * 0.3;
        for (const dx of [-L, 0, L]) {
            ctx.fillStyle = `rgba(${Math.round(255 * fonce * 0.55)},${Math.round(255 * fonce * 0.4)},${Math.round(255 * fonce * 0.28)},${0.55 + alea() * 0.4})`;
            ctx.beginPath();
            ctx.ellipse(x + dx, y, r * 1.05, r, alea() * 3, 0, Math.PI * 2);
            ctx.fill();
        }
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
    return t;
}

/* ── Crème d'expresso : spirale tigrée calculée au pixel, puis bulles dessinées en haute définition ── */
const RAMPE = [
    [0.00, [52, 26, 12]], [0.25, [96, 56, 28]], [0.5, [146, 94, 52]],
    [0.75, [176, 124, 74]], [1.00, [196, 146, 92]],
];
function rampe(v) {
    v = borne(v);
    for (let i = 1; i < RAMPE.length; i++) {
        if (v <= RAMPE[i][0]) {
            const [a, ca] = RAMPE[i - 1], [b, cb] = RAMPE[i];
            const t = (v - a) / (b - a);
            return [ca[0] + (cb[0] - ca[0]) * t, ca[1] + (cb[1] - ca[1]) * t, ca[2] + (cb[2] - ca[2]) * t];
        }
    }
    return RAMPE[RAMPE.length - 1][1];
}
function materiauCremaExpresso(disposables) {
    // crème dessinée en 1024 et fond calculé point par point en 512 (2048 et 1024 retardaient la tasse ; à ~70 px à l'écran rien ne change) ;
    // ech garde aux bulles leur taille d'origine
    const T = 1024, B = 512, m = T / 2, ech = T / 2048;
    const alea = hasard(42);
    const fond = toile(B, B);
    const fctx = fond.getContext('2d');
    const img = fctx.createImageData(B, B);
    for (let j = 0; j < B; j++) {
        for (let i = 0; i < B; i++) {
            const x = (i + 0.5) / B * 2 - 1, y = (j + 0.5) / B * 2 - 1;
            const rho = Math.min(1.04, Math.hypot(x, y));
            const th = Math.atan2(y, x) / (Math.PI * 2) + 0.5;
            // crème noisette presque uniforme : marbrures brunes très fines, sans volutes
            const fin1 = bruit(x * 38 + 10, y * 38 + 10, 0, 0, 4);
            const fin2 = bruit(x * 90 + 70, y * 90 + 70, 0, 0, 8);
            const doux = bruit(x * 3 + 40, y * 3 + 40, 0, 0, 21);
            const marbre = bruit(x * 16 + 5, y * 16 + 5, 0, 0, 33) * 0.6 + fin1 * 0.4;
            let v = 0.68 + (doux - 0.5) * 0.14 + (fin2 - 0.5) * 0.1 - 0.12 * lisse(0.3, 0.9, rho);
            v -= 0.3 * lisse(0.6, 0.8, marbre) * (0.5 + 0.5 * lisse(0.2, 0.8, rho));   // petites marbrures foncées
            v -= 0.34 * lisse(0.78, 1.0, rho) + 0.3 * lisse(0.95, 1.03, rho);          // bord plus foncé contre la paroi
            const [r, g, b] = rampe(v);
            const k = (j * B + i) * 4;
            img.data[k] = r;
            img.data[k + 1] = g;
            img.data[k + 2] = b;
            img.data[k + 3] = 255;
        }
    }
    fctx.putImageData(img, 0, 0);

    const c = toile(T, T);
    const ctx = c.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(fond, 0, 0, T, T);

    const mousse = [250, 222, 168], noir = [32, 14, 6];
    // microbulles : plus denses et plus grosses vers la paroi
    for (let k = 0; k < 6000; k++) {
        const a = alea() * Math.PI * 2;
        const r = Math.sqrt(alea()) * m * 0.97;
        const bord = lisse(0.55, 1, r / m);
        const rayon = (0.7 + Math.pow(alea(), 2.6) * (2.8 + bord * 4.2)) * ech;
        if (alea() > 0.35 + bord * 0.65) continue;
        const x = m + Math.cos(a) * r, y = m + Math.sin(a) * r;
        ctx.fillStyle = rgba(noir, 0.16 + alea() * 0.1);
        ctx.beginPath();
        ctx.arc(x + rayon * 0.28, y + rayon * 0.34, rayon, 0, Math.PI * 2);
        ctx.fill();
        const g = ctx.createRadialGradient(x - rayon * 0.2, y - rayon * 0.25, rayon * 0.1, x, y, rayon);
        g.addColorStop(0, rgba(mousse, 0.05));
        g.addColorStop(0.7, rgba(mousse, 0.16 + bord * 0.1));
        g.addColorStop(1, rgba(mousse, 0.46));
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(x, y, rayon, 0, Math.PI * 2);
        ctx.fill();
        if (rayon > 2.2 * ech) {
            ctx.fillStyle = rgba([255, 244, 220], 0.55);
            ctx.beginPath();
            ctx.arc(x - rayon * 0.35, y - rayon * 0.4, rayon * 0.2, 0, Math.PI * 2);
            ctx.fill();
        }
    }
    // chapelet de grosses bulles collées à la paroi
    for (let k = 0; k < 150; k++) {
        const a = alea() * Math.PI * 2;
        const r = m * (0.9 + alea() * 0.07);
        const x = m + Math.cos(a) * r, y = m + Math.sin(a) * r;
        const rayon = (3.5 + alea() * 6) * ech;
        ctx.fillStyle = rgba(noir, 0.22);
        ctx.beginPath();
        ctx.arc(x + 2 * ech, y + 2.5 * ech, rayon, 0, Math.PI * 2);
        ctx.fill();
        const g = ctx.createRadialGradient(x - rayon * 0.25, y - rayon * 0.3, 0, x, y, rayon);
        g.addColorStop(0, rgba([236, 184, 112], 0.3));
        g.addColorStop(0.8, rgba([226, 160, 90], 0.25));
        g.addColorStop(1, rgba(mousse, 0.6));
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(x, y, rayon, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = rgba([255, 246, 226], 0.8);
        ctx.beginPath();
        ctx.arc(x - rayon * 0.38, y - rayon * 0.42, rayon * 0.2, 0, Math.PI * 2);
        ctx.fill();
    }
    // liseré de mousse plus clair juste avant l'extrême bord, puis bord noyé de café foncé
    const bord = ctx.createRadialGradient(m, m, m * 0.84, m, m, m);
    bord.addColorStop(0, rgba(noir, 0));
    bord.addColorStop(0.5, rgba([80, 32, 12], 0.22));
    bord.addColorStop(0.86, rgba([36, 14, 5], 0.62));
    bord.addColorStop(1, rgba([22, 9, 3], 0.95));
    ctx.fillStyle = bord;
    ctx.fillRect(0, 0, T, T);

    const lueur = ctx.createRadialGradient(m * 0.72, m * 0.62, 0, m * 0.72, m * 0.62, m * 0.62);
    lueur.addColorStop(0, 'rgba(255,236,200,0.22)');
    lueur.addColorStop(1, 'rgba(255,236,200,0)');
    ctx.fillStyle = lueur;
    ctx.fillRect(0, 0, T, T);

    const map = new THREE.CanvasTexture(c);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 8;

    // relief : bulles bombées + très légère houle
    const R = 1024;
    const rb = toile(R, R);
    const rctx = rb.getContext('2d');
    rctx.fillStyle = 'rgb(128,128,128)';
    rctx.fillRect(0, 0, R, R);
    for (let k = 0; k < 5200; k++) {
        const a = alea() * Math.PI * 2, r = Math.sqrt(alea()) * (R / 2) * 0.97;
        const bordR = lisse(0.55, 1, r / (R / 2));
        if (alea() > 0.35 + bordR * 0.65) continue;
        const x = R / 2 + Math.cos(a) * r, y = R / 2 + Math.sin(a) * r;
        const rayon = 0.6 + Math.pow(alea(), 2.4) * (1.5 + bordR * 3);
        const g = rctx.createRadialGradient(x, y, 0, x, y, rayon);
        g.addColorStop(0, 'rgba(235,235,235,0.85)');
        g.addColorStop(0.7, 'rgba(190,190,190,0.5)');
        g.addColorStop(1, 'rgba(70,70,70,0.55)');
        rctx.fillStyle = g;
        rctx.beginPath();
        rctx.arc(x, y, rayon, 0, Math.PI * 2);
        rctx.fill();
    }
    const bumpMap = new THREE.CanvasTexture(rb);

    const mat = new THREE.MeshPhysicalMaterial({
        map,
        bumpMap,
        bumpScale: 0.011,
        roughness: 0.22,
        metalness: 0,
        ior: 1.36,
        specularIntensity: 0.8,
        clearcoat: 0.7,
        clearcoatRoughness: 0.14,
        envMapIntensity: 1.1,
    });
    disposables.push(map, bumpMap, mat, fond);
    return mat;
}

/* ── Anse : boucle charnue à section ovale, évasée aux attaches ── */
function geometrieAnse(profilExt, F, ovale) {
    const yHaut = 0.495, yBas = 0.21;
    const rHaut = rayonProfil(profilExt, yHaut) - 0.015;
    const rBas = rayonProfil(profilExt, yBas) - 0.015;
    const courbe = new THREE.CatmullRomCurve3([
        new THREE.Vector3(rHaut, yHaut, 0),
        new THREE.Vector3(rHaut + 0.065, yHaut + 0.014, 0),
        new THREE.Vector3(0.495, 0.495, 0),
        new THREE.Vector3(0.545, 0.425, 0),
        new THREE.Vector3(0.542, 0.335, 0),
        new THREE.Vector3(0.482, 0.258, 0),
        new THREE.Vector3(rBas + 0.065, yBas + 0.008, 0),
        new THREE.Vector3(rBas, yBas, 0),
    ], false, 'centripetal');

    const pas = 160, tour = 40, rayon = F.anseR, largeur = F.anseL;
    const g = new THREE.TubeGeometry(courbe, pas, rayon, tour, false);
    const pos = g.attributes.position, nor = g.attributes.normal;
    const centre = new THREE.Vector3(), v = new THREE.Vector3(), n = new THREE.Vector3();
    for (let k = 0; k < pos.count; k++) {
        const u = Math.floor(k / (tour + 1)) / pas;
        courbe.getPointAt(u, centre);
        const bout = Math.max(1 - u / 0.17, 1 - (1 - u) / 0.17, 0);
        const evase = 1 + 0.48 * bout * bout;
        // l'anse s'aplatit légèrement au milieu (appui du doigt) : section plus large que haute
        const milieu = Math.sin(u * Math.PI);
        const aplat = 1 - ovale * 0.18 * milieu;
        v.fromBufferAttribute(pos, k).sub(centre);
        v.x *= evase * aplat;
        v.y *= evase * 0.92 * aplat;
        v.z *= evase * largeur;
        pos.setXYZ(k, centre.x + v.x, centre.y + v.y, centre.z + v.z);
        n.fromBufferAttribute(nor, k);
        n.z /= largeur;
        n.normalize();
        nor.setXYZ(k, n.x, n.y, n.z);
    }
    return g;
}

/* ── Cuillère : cuilleron creux à bord fin, col, manche galbé qui s'élargit en spatule ── */
function geometrieCuillere() {
    const NU = 220, M = 36, L = 0.80;
    const pos = [], idx = [], bas = [];
    for (let iu = 0; iu <= NU; iu++) {
        const t = iu / NU, x = t * L;
        const tb = t / 0.36;
        let w, creux, th, yc, arete = 0;
        if (t <= 0.36) {
            // cuilleron ovale à bord net, plus large vers l'avant, creux profond
            const p = 0.56;
            w = tb < p
                ? Math.sqrt(Math.max(0, 1 - Math.pow((tb - p) / p, 2)))
                : 0.12 + 0.88 * (0.5 + 0.5 * Math.cos(Math.PI * Math.pow((tb - p) / (1 - p), 0.85)));
            w = 0.013 + 0.068 * w;
            creux = 0.036 * Math.pow(Math.max(0, 1 - Math.pow((tb - 0.5) / 0.5, 2)), 0.65);
            th = 0.0105;
            yc = 0.007 * (1 - tb) + 0.003 * tb;
        } else {
            // col qui s'affine, manche à arête centrale, bout élargi en spatule arrondie
            const s = (t - 0.36) / 0.64;
            const neck = 0.012;
            w = neck + 0.004 * (1 - lisse(0, 0.18, s)) + 0.020 * lisse(0.2, 0.92, s) * lisse(0.2, 0.92, s) + 0.006 * lisse(0.7, 0.95, s);
            if (s > 0.9) w *= Math.sqrt(Math.max(0, 1 - Math.pow((s - 0.9) / 0.1, 2))) * 0.97 + 0.03;
            creux = -0.0045 * lisse(0.08, 0.3, s);
            arete = 0.0035 * lisse(0.12, 0.4, s) * (1 - 0.5 * lisse(0.85, 1, s));
            th = 0.0078 - 0.001 * s;
            yc = 0.003 + 0.020 * lisse(0.0, 0.4, s) - 0.003 * lisse(0.78, 1, s);
        }
        w = Math.max(w, 1e-4);
        const tops = [], bots = [];
        for (let j = 0; j <= M; j++) {
            const z = -w * Math.cos(Math.PI * j / M);
            const q = z / w, s2 = Math.min(1, q * q);
            const yTop = yc - creux * (1 - s2) + arete * Math.pow(1 - Math.abs(q), 1.6);
            const ep = 0.0034 + (th - 0.0034) * Math.pow(1 - s2, 0.45);
            tops.push([x, yTop, z]);
            bots.push([x, yTop - ep, z]);
        }
        for (const p of tops) pos.push(...p);
        for (let j = M; j >= 0; j--) pos.push(...bots[j]);
        bas.push(Math.min(...bots.map((p) => p[1])));
    }
    const stride = 2 * (M + 1);
    for (let iu = 0; iu < NU; iu++) {
        for (let iv = 0; iv < stride; iv++) {
            const a = iu * stride + iv;
            const b = (iu + 1) * stride + iv;
            const jn = (iv + 1) % stride;
            const c = (iu + 1) * stride + jn;
            const d = iu * stride + jn;
            idx.push(a, d, b, b, d, c);
        }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    g.userData.longueur = L;
    g.userData.bas = bas;
    return g;
}

/* ── Ombre de contact : voile large décalé, ombre moyenne, ombre serrée sous le pied de la soucoupe ── */
function materiauOmbreContact(nuit, disposables) {
    const S = 1024, c0 = S / 2;
    const c = toile(S, S);
    const ctx = c.getContext('2d');
    ctx.save();
    ctx.translate(c0 + 56, c0 - 44);
    ctx.scale(1.12, 0.96);
    const g2 = ctx.createRadialGradient(0, 0, 40, 0, 0, 440);
    g2.addColorStop(0, rgba(nuit, 0.30));
    g2.addColorStop(0.5, rgba(nuit, 0.15));
    g2.addColorStop(0.8, rgba(nuit, 0.045));
    g2.addColorStop(1, rgba(nuit, 0));
    ctx.fillStyle = g2;
    ctx.fillRect(-460, -460, 920, 920);
    ctx.restore();
    const g1 = ctx.createRadialGradient(c0, c0, 30, c0, c0, 400);
    g1.addColorStop(0, rgba(nuit, 0.7));
    g1.addColorStop(0.5, rgba(nuit, 0.5));
    g1.addColorStop(0.66, rgba(nuit, 0.3));
    g1.addColorStop(0.8, rgba(nuit, 0.1));
    g1.addColorStop(0.92, rgba(nuit, 0.02));
    g1.addColorStop(1, rgba(nuit, 0));
    ctx.fillStyle = g1;
    ctx.fillRect(0, 0, S, S);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    const mat = new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, toneMapped: false });
    disposables.push(t, mat);
    return mat;
}

// Coloration sommet par sommet
function peindreSommets(geometrie, profil, fn) {
    const nb = geometrie.attributes.position.count;
    const parTour = profil.length;
    const cols = new Float32Array(nb * 3);
    for (let k = 0; k < nb; k++) {
        const [r, g, b] = fn(profil[k % parTour], k);
        cols[k * 3] = r;
        cols[k * 3 + 1] = g;
        cols[k * 3 + 2] = b;
    }
    geometrie.setAttribute('color', new THREE.BufferAttribute(cols, 3));
}

/* ── Assemblage complet ── */
export function construireExpresso(element, nuit, matMetal) {
    const disposables = [];
    const st = getComputedStyle(element);
    const j = (n, def) => octets(st.getPropertyValue(n).trim() || def);
    const F = CFG.forme;
    const col = CFG.couleurs(j, melange);
    const cExt = couleurO(col.ext), cBlanc = couleurO(col.int);

    // émaux
    const normalEmail = textureNormalEmail();
    disposables.push(normalEmail);
    const normExt = normalEmail.clone(); normExt.repeat.set(5, 2.4); normExt.needsUpdate = true;
    const normSou = normalEmail.clone(); normSou.repeat.set(7, 1.6); normSou.needsUpdate = true;
    disposables.push(normExt, normSou);
    const moucheExt = CFG.mouchete ? textureMouchetee(CFG.mouchete) : null;
    if (moucheExt) disposables.push(moucheExt);

    const matExt = new THREE.MeshPhysicalMaterial({
        color: cExt,
        map: moucheExt,
        vertexColors: true,
        roughness: CFG.rugosExt ?? 0.15,
        metalness: 0,
        ior: 1.54,
        clearcoat: 1.0,
        clearcoatRoughness: CFG.vernis ?? 0.035,
        normalMap: normExt,
        normalScale: new THREE.Vector2(CFG.peau, CFG.peau),
        envMapIntensity: 1.45,
    });
    const matInt = new THREE.MeshPhysicalMaterial({
        color: cBlanc,
        vertexColors: true,
        roughness: 0.1,
        metalness: 0,
        ior: 1.54,
        clearcoat: 1.0,
        clearcoatRoughness: 0.03,
        envMapIntensity: 1.15,
    });
    const matSoucoupe = new THREE.MeshPhysicalMaterial({
        color: couleurO(col.sou),
        map: moucheExt && CFG.mouchete.soucoupe ? moucheExt : null,
        vertexColors: true,
        roughness: 0.11,
        metalness: 0,
        ior: 1.54,
        clearcoat: 1.0,
        clearcoatRoughness: 0.035,
        normalMap: normSou,
        normalScale: new THREE.Vector2(CFG.peau * 0.7, CFG.peau * 0.7),
        envMapIntensity: 1.15,
    });
    const matTerre = new THREE.MeshStandardMaterial({
        color: couleurO(col.terre),
        vertexColors: true,
        roughness: 0.9,
        metalness: 0,
        normalMap: normSou,
        normalScale: new THREE.Vector2(0.5, 0.5),
        envMapIntensity: 0.4,
    });
    // laiton doré poli : métal pur, rugosité basse, reflets francs de l'environnement
    const matCuillere = new THREE.MeshPhysicalMaterial({
        color: couleurO([226, 186, 108]), metalness: 1, roughness: 0.09, envMapIntensity: 2.3,
        clearcoat: 0.25, clearcoatRoughness: 0.05,
    });

    const matCafe = materiauCremaExpresso(disposables);
    const matOmbre = materiauOmbreContact(nuit, disposables);
    disposables.push(matExt, matInt, matSoucoupe, matTerre, matCuillere);

    /* ── profils ── */
    const cx = F.fin[0] - F.lipR;        // centre de la lèvre
    const pPied = assembler([
        [ligne([0, 0.030], [0.138, 0.030]), 3],
        [quad([0.138, 0.030], [0.162, 0.030], [0.166, 0.012]), 8],
        [quad([0.166, 0.012], [0.168, 0], [0.182, 0]), 8],
        [ligne([0.182, 0], [0.206, 0]), 4],
        [quad([0.206, 0], [0.224, 0], [F.pied, 0.016]), 8],
        [ligne([F.pied, 0.016], [F.pied, 0.052]), 6],
    ]);
    const pExt = assembler([
        [quad([F.pied, 0.052], [F.pied + 0.001, 0.062], [0.240, 0.076]), 14],
        [cubique([0.240, 0.076], F.c1, F.c2, F.fin), 120],
        [arc(cx, F.lipY, F.lipR, 0, Math.PI * 0.46), 22],
    ]);
    const pInt = assembler([
        [arc(cx, F.lipY, F.lipR, Math.PI * 0.44, Math.PI), 24],
        [cubique([cx - F.lipR, F.lipY], F.intC1, F.intC2, F.fond), 120],
        [ligne(F.fond, [0, F.fond[1]]), 4],
    ]);
    const pPiedS = assembler([
        [ligne([0, 0.018], [0.22, 0.018]), 3],
        [quad([0.22, 0.018], [0.238, 0.018], [0.242, 0.006]), 8],
        [quad([0.242, 0.006], [0.246, 0], [0.256, 0]), 8],
        [ligne([0.256, 0], [0.292, 0]), 4],
        [quad([0.292, 0], [0.304, 0], [0.308, 0.012]), 8],
        [ligne([0.308, 0.012], [0.312, 0.02]), 2],
    ]);
    const pSoucoupe = assembler([
        [cubique([0.312, 0.02], [0.43, 0.026], [0.57, 0.052], [0.636, 0.102]), 56],
        [arc(0.622, 0.107, 0.014, -0.35, Math.PI), 22],
        [cubique([0.608, 0.107], [0.59, 0.095], [0.46, 0.070], [0.292, 0.0625]), 80],
        [cubique([0.292, 0.0625], [0.262, 0.0612], [0.246, 0.058], [0.236, 0.050]), 14],
        [cubique([0.236, 0.050], [0.230, 0.0445], [0.222, 0.0440], [0.208, 0.0440]), 12],
        [ligne([0.208, 0.044], [0, 0.044]), 4],
    ]);

    const gPied = new THREE.LatheGeometry(pPied, SEGMENTS);
    const gExt = new THREE.LatheGeometry(pExt, SEGMENTS);
    const gInt = new THREE.LatheGeometry(pInt, SEGMENTS);
    const gAnse = geometrieAnse(pExt, F, CFG.anseOvale ?? 1);
    const gPiedS = new THREE.LatheGeometry(pPiedS, SEGMENTS);
    const gSoucoupe = new THREE.LatheGeometry(pSoucoupe, SEGMENTS);
    const gCuillere = geometrieCuillere();

    /* ── crème : surface de révolution avec ménisque qui épouse la paroi ── */
    const niveauCafe = 0.505;
    const rParoi = (y) => rayonProfil(pInt, y);
    const rCafe = rParoi(niveauCafe + 0.014) - 0.0015;
    const profCafe = [];
    for (let i = 0; i <= 44; i++) {
        const r = (i / 44) * rCafe * 0.9;
        profCafe.push(V(r, niveauCafe + 0.0035 * (1 - Math.pow(r / rCafe, 2))));
    }
    for (let i = 1; i <= 16; i++) {
        const u = i / 16;
        const r = rCafe * (0.9 + 0.1 * u);
        const monte = 0.017 * Math.pow(u, 2.4);        // ménisque : la crème remonte contre la paroi
        profCafe.push(V(Math.min(r, rParoi(niveauCafe + monte) - 0.0015), niveauCafe + 0.0035 * (1 - 0.81) + monte));
    }
    profCafe.reverse();   // sens paroi -> centre : normales vers le haut
    const gCafe = new THREE.LatheGeometry(profCafe, SEGMENTS);
    {
        // UV plans centrés pour plaquer la texture de crème en disque
        const p = gCafe.attributes.position, uv = gCafe.attributes.uv;
        const R = rCafe;
        for (let k = 0; k < p.count; k++) {
            uv.setXY(k, 0.5 + p.getX(k) / (2 * R), 0.5 - p.getZ(k) / (2 * R));
        }
        // la normale d'un lathe poussée vers le haut sur la partie plate
    }

    /* ── peintures de sommets ── */
    const linC = [cExt.r, cExt.g, cExt.b];
    const linB = [cBlanc.r, cBlanc.g, cBlanc.b];
    peindreSommets(gPied, pPied, (p) => {
        const s = 0.56 + 0.34 * lisse(0, 0.045, p.y);
        return [s, s, s];
    });
    peindreSommets(gPiedS, pPiedS, () => [0.78, 0.78, 0.78]);
    peindreSommets(gExt, pExt, (p) => {
        // émail aminci sur la lèvre (le blanc affleure), émail épais et plus sombre au-dessus du pied
        const amince = Math.min(1, (lisse(0.57, 0.605, p.y) * 0.025 + lisse(0.597, 0.612, p.y) * 0.05) * (CFG.amince ?? 1));
        const epais = Math.exp(-Math.pow((p.y - 0.09) / 0.03, 2)) * 0.2;
        const l = col.levre;
        return linC.map((c, i) => {
            const cible = linB[i] * l[i];
            const k = 1 - epais;
            return (c + (cible - c) * amince) * k / c;
        });
    });
    peindreSommets(gInt, pInt, (p) => {
        const occl = 1 - 0.18 * (1 - lisse(niveauCafe, 0.58, p.y)) - 0.1 * (1 - lisse(0.13, 0.4, p.y));
        const mouille = Math.exp(-Math.pow((p.y - (niveauCafe + 0.015)) / 0.02, 2)) * (p.x > 0.18 ? 0.55 : 0);
        const trace = p.y < niveauCafe + 0.05 ? 0.5 * (1 - lisse(niveauCafe + 0.012, niveauCafe + 0.05, p.y)) : 0;
        const m = Math.min(1, mouille + trace);
        const lv = CFG.levreInt;
        const bord = lv ? lisse(F.lipY + 0.013, F.lipY + 0.022, p.y) : 0;
        const r = occl * (1 - m * 0.45), g = occl * (1 - m * 0.68), b = occl * (1 - m * 0.84);
        return lv ? [r * (1 - bord * (1 - lv[0])), g * (1 - bord * (1 - lv[1])), b * (1 - bord * (1 - lv[2]))] : [r, g, b];
    });
    const gOmbre = new THREE.PlaneGeometry(1.72, 1.72);
    disposables.push(gPied, gExt, gInt, gAnse, gPiedS, gSoucoupe, gCuillere, gCafe, gOmbre);

    const groupe = new THREE.Group();
    const ajouter = (g, m, parent, porte, recoit) => {
        const o = new THREE.Mesh(g, m);
        o.castShadow = porte;
        o.receiveShadow = recoit;
        parent.add(o);
        return o;
    };

    // l'anse partage l'émail extérieur : couleurs de sommets neutres
    gAnse.setAttribute('color', new THREE.BufferAttribute(new Float32Array(gAnse.attributes.position.count * 3).fill(1), 3));

    ajouter(gPiedS, matTerre, groupe, false, false);
    ajouter(gSoucoupe, matSoucoupe, groupe, true, true);

    const tasse = new THREE.Group();
    tasse.position.y = 0.044;
    groupe.add(tasse);
    ajouter(gPied, matTerre, tasse, true, false);
    ajouter(gExt, matExt, tasse, true, true);
    ajouter(gInt, matInt, tasse, false, true);
    ajouter(gAnse, matExt, tasse, true, true);
    ajouter(gCafe, matCafe, tasse, false, true).position.y = niveauCafe - niveauCafe;

    /* ── cuillère : posée sur l'aile devant la tasse, manche appuyé sur le rebord ── */
    const L = gCuillere.userData.longueur, bas = gCuillere.userData.bas;
    const phi = CFG.cuillerePhi ?? 0.16;                       // direction dans le plan de la soucoupe
    const dep = CFG.cuillereDepart ?? [-0.36, 0.45];           // où se trouve l'extrémité du cuilleron
    const dir = [Math.cos(phi), Math.sin(phi)];
    const hSou = (t) => hauteurDessus(pSoucoupe, Math.hypot(dep[0] + dir[0] * t, dep[1] + dir[1] * t));
    // pente : du centre du cuilleron au point où le manche croise le rebord
    let tRebord = L * 0.5;
    for (let t = L * 0.2; t < L; t += 0.005) {
        if (Math.hypot(dep[0] + dir[0] * t, dep[1] + dir[1] * t) > 0.612) { tRebord = t; break; }
    }
    const tBol = 0.14;
    const pente = (hSou(tRebord) - hSou(tBol)) / (tRebord - tBol);
    // décalage vertical pour que le dessous ne traverse nulle part la porcelaine
    let decal = -1;
    for (let iu = 0; iu < bas.length; iu++) {
        const t = (iu / (bas.length - 1)) * L;
        const ligneY = pente * (t - tBol);
        decal = Math.max(decal, hSou(t) - (ligneY + bas[iu]));
    }
    const cuillere = ajouter(gCuillere, matCuillere, groupe, true, true);
    cuillere.rotation.order = 'YZX';
    cuillere.rotation.set(0, -phi, Math.atan(pente));
    cuillere.position.set(dep[0], decal + pente * (0 - tBol) + 0.0006, dep[1]);
    cuillere.position.y += 0;

    peindreSommets(gSoucoupe, pSoucoupe, (p, k) => {
        const creux = p.y < 0.068 && p.x < 0.34
            ? Math.min(0.46, 0.38 * Math.exp(-Math.pow((p.x - 0.215) / 0.055, 2)) + 0.2 * (1 - lisse(0.22, 0.36, p.x)))
            : 0;
        // fin liseré sombre au creux de la gorge où la tasse se cale
        const gorge = Math.exp(-Math.pow((p.x - 0.258) / 0.012, 2)) * (p.y > 0.05 && p.y < 0.07 ? 0.08 : 0);
        const filet = p.x > 0.605 && p.y > 0.098 ? lisse(0.605, 0.620, p.x) * col.filetForce : 0;
        const aile = 0.07 * lisse(0.36, 0.6, p.x) * (p.y > 0.05 ? 1 : 0) + 0.2 * (1 - lisse(0.3, 0.52, p.x)) * (p.y > 0.05 ? 1 : 0);   // voile très léger : l'aile se teinte vers le rebord
        // ombre de contact douce de la cuillère sur l'aile (distance au segment de la cuillère)
        const px = gSoucoupe.attributes.position.getX(k), pz = gSoucoupe.attributes.position.getZ(k);
        const qx = px - dep[0] - 0.008, qz = pz - dep[1] - 0.012;
        const tt = borne(qx * dir[0] + qz * dir[1], 0, L);
        const dd = Math.hypot(qx - dir[0] * tt, qz - dir[1] * tt);
        const lar = tt < L * 0.36 ? 0.06 : 0.026;
        const ombreC = (tt < L * 0.36 ? 0.55 : 0.4) * Math.exp(-Math.pow(dd / lar, 2)) * (p.y > 0.05 ? 1 : 0);
        const kk = 1 - creux - gorge - aile - ombreC;
        const f = col.filet;
        return [kk * (1 - filet * (1 - f[0])), kk * (1 - filet * (1 - f[1])), kk * (1 - filet * (1 - f[2]))];
    });


    const ombreContact = new THREE.Mesh(gOmbre, matOmbre);
    ombreContact.rotation.x = -Math.PI / 2;
    ombreContact.position.set(0.05, 0.001, -0.04);
    ombreContact.renderOrder = 1;
    groupe.add(ombreContact);

    return { groupe, rayonSoucoupe: 0.64, disposables };
}
