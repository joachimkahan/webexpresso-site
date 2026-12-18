// site.js : petits gestes du site WebExpresso. Le site fonctionne en entier sans ce script.
(function () {
    'use strict';

    // En-tête collant : au défilement, le bandeau s'efface et seule la capsule du menu reste flottante (centrage sur petit écran).
    var entete = document.querySelector('.entete');
    if (entete) {
        var defile = false;
        var majDefilement = function () {
            var y = window.scrollY;
            var suivant = defile ? y > 16 : y > 48;
            if (suivant !== defile) {
                defile = suivant;
                entete.classList.toggle('entete--defil', defile);
            }
        };
        window.addEventListener('scroll', majDefilement, { passive: true });
        majDefilement();
    }
    var rail = document.querySelector('.menu');
    if (rail) {
        var majMasqueRail = function () {
            var deborde = rail.scrollWidth > rail.clientWidth + 4;
            var bout = !deborde || (rail.scrollLeft + rail.clientWidth >= rail.scrollWidth - 4);
            rail.classList.toggle('menu--deborde', deborde);
            rail.classList.toggle('menu--fin', bout);
        };
        var active = rail.querySelector('a[aria-current="page"]');
        if (active && rail.scrollWidth > rail.clientWidth + 4) {
            rail.scrollLeft = Math.max(0, active.offsetLeft - (rail.clientWidth - active.offsetWidth) / 2);
        }
        rail.addEventListener('scroll', majMasqueRail, { passive: true });
        window.addEventListener('resize', majMasqueRail, { passive: true });
        majMasqueRail();
    }

    // iPhone : un écouteur de toucher (passif) suffit à faire jouer l'enfoncement des boutons (:active).
    document.addEventListener('touchstart', function () {}, { passive: true });

    // Mouvement d'ambiance (fumée des tasses, téléphérique, coches, feuille, soleil, gestes des étapes ; tampon et trait de craie joués une fois) : sans ce script, les dessins sont complets et immobiles.
    var dessins = document.querySelectorAll('.planche-anime, .picto--tasse');
    // Gestes des étapes (clé, calendrier, ticket) : un cycle commun, un seul geste à la fois ; ils jouent ou s'arrêtent tous ensemble.
    var gestes = document.querySelectorAll(':is(.etape, .pas) :is(.picto--cle, .picto--calendrier, .picto--ticket)');
    // Joués une fois (tampon « Recommandée »), quand l'élément est bien entré dans l'écran.
    var unefois = document.querySelectorAll('.tampon');
    var bouton = document.querySelector('[data-ambiance]');
    var CLE = 'wx-animations-arretees';
    var reduit = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    function lireChoix() {
        try { return window.localStorage.getItem(CLE) === '1'; } catch (e) { return false; }
    }
    function ecrireChoix(arretees) {
        try {
            if (arretees) window.localStorage.setItem(CLE, '1');
            else window.localStorage.removeItem(CLE);
        } catch (e) { /* stockage indisponible : le choix ne sera pas gardé */ }
    }
    function appliquer(arretees) {
        document.documentElement.classList.toggle('ambiance-coupee', arretees);
        if (bouton) {
            bouton.setAttribute('aria-pressed', arretees ? 'true' : 'false');
            bouton.textContent = bouton.getAttribute(arretees ? 'data-relancer' : 'data-arreter');
        }
    }

    appliquer(lireChoix());   // le choix gardé s'applique dès le chargement, avant que le moindre dessin ne soit lancé

    // Un dessin ne bouge que lorsqu'il est à l'écran : la classe en-vue lève la pause posée par la feuille de style.
    if (!reduit && dessins.length && 'IntersectionObserver' in window) {
        var observateur = new IntersectionObserver(function (entrees) {
            entrees.forEach(function (entree) { entree.target.classList.toggle('en-vue', entree.isIntersecting); });
        });
        Array.prototype.forEach.call(dessins, function (dessin) { observateur.observe(dessin); });

        if (gestes.length) {
            var vus = new Set();
            var observateurGestes = new IntersectionObserver(function (entrees) {
                entrees.forEach(function (entree) {
                    if (entree.isIntersecting) vus.add(entree.target); else vus.delete(entree.target);
                });
                Array.prototype.forEach.call(gestes, function (geste) { geste.classList.toggle('en-vue', vus.size > 0); });
            });
            Array.prototype.forEach.call(gestes, function (geste) { observateurGestes.observe(geste); });
        }

        // Tant que ce drapeau manque (sans script), les mouvements joués une fois ne cachent rien : l'état final est affiché.
        document.documentElement.classList.add('anime-pret');
        if (unefois.length) {
            var observateurUneFois = new IntersectionObserver(function (entrees) {
                entrees.forEach(function (entree) {
                    if (!entree.isIntersecting) return;
                    entree.target.classList.add('en-vue');
                    observateurUneFois.unobserve(entree.target);
                });
            }, { rootMargin: '0px 0px -18% 0px' });
            Array.prototype.forEach.call(unefois, function (element) { observateurUneFois.observe(element); });
        }
    }

    // Objet en 3D (page Exemples) : son module se charge quand la scène approche de l'écran (1200 px avant) ;
    // son fichier est téléchargé dès que la page est au repos, pour être déjà là à ce moment.
    // Sans ce script, sans module, sans WebGL ou sur un appareil modeste, l'image de secours reste, sans erreur.
    var scenes3d = document.querySelectorAll('[data-scene-3d]');
    var scriptSite = document.currentScript;
    var captureTasse = /[?&]capture-tasse\b/.test(location.search);   // mode d'atelier : produit l'image de secours
    var connexion = navigator.connection || {};
    var modeste = connexion.saveData || (navigator.deviceMemory && navigator.deviceMemory < 4)
        || (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 2);
    if (scenes3d.length && scriptSite && 'IntersectionObserver' in window && (captureTasse || !modeste)) {
        var moduleCharge = false;
        var adresse = scriptSite.src.replace(/site\.js(\?.*)?$/, 'tasse-3d/tasse.min.js$1');
        // Téléchargement anticipé, sans rien exécuter ; un navigateur qui ne connaît pas « modulepreload » l'ignore.
        var avancer = function () {
            var avance = document.createElement('link');
            avance.rel = 'modulepreload';
            avance.href = adresse;
            document.head.appendChild(avance);
        };
        var auRepos = function () {
            if (window.requestIdleCallback) window.requestIdleCallback(avancer, { timeout: 3000 });
            else window.setTimeout(avancer, 1200);
        };
        if (document.readyState === 'complete') auRepos();
        else window.addEventListener('load', auRepos);
        var approcher = function (figure) {
            figure.setAttribute('data-scene-3d-proche', '');
            if (moduleCharge) { document.dispatchEvent(new Event('scene3d:proche')); return; }
            moduleCharge = true;
            // Un script de type module, posé à la demande : un vieux navigateur l'ignore, et ce script-ci reste lisible partout.
            var module = document.createElement('script');
            module.type = 'module';
            module.src = adresse;
            document.head.appendChild(module);
        };
        if (captureTasse) Array.prototype.forEach.call(scenes3d, approcher);
        else {
            var observateur3d = new IntersectionObserver(function (entrees) {
                entrees.forEach(function (entree) {
                    if (!entree.isIntersecting) return;
                    observateur3d.unobserve(entree.target);
                    approcher(entree.target);
                });
            }, { rootMargin: '1200px 0px' });
            Array.prototype.forEach.call(scenes3d, function (figure) { observateur3d.observe(figure); });
        }
    }

    // Poste de démonstration en 3D (haut de l'accueil) : visible à l'ouverture, il est lancé tout de suite ; plus bas, son
    // fichier est téléchargé d'avance une fois la page au repos, puis lancé dès que le poste est à moins de 1200 px de l'écran.
    // Le module vérifie lui-même WebGL ; sans ce script, sans module, sans WebGL ou sur un appareil modeste, l'image de secours reste.
    var postes = document.querySelectorAll('[data-poste-ordinateur]');
    var capturePoste = /[?&]poste-capture\b/.test(location.search);   // mode d'atelier : produit l'image de secours
    if (postes.length && scriptSite && 'IntersectionObserver' in window && (capturePoste || !modeste)) {
        var adressePoste = scriptSite.src.replace(/site\.js(\?.*)?$/, 'poste-3d/poste.min.js$1');
        var lancerPoste = function () {
            var module = document.createElement('script');
            module.type = 'module';
            module.src = adressePoste;
            document.head.appendChild(module);
        };
        var preparerPoste = function () {
            var avance = document.createElement('link');
            avance.rel = 'modulepreload';
            avance.href = adressePoste;
            document.head.appendChild(avance);
            var observateurPoste = new IntersectionObserver(function (entrees) {
                if (!entrees.some(function (entree) { return entree.isIntersecting; })) return;
                observateurPoste.disconnect();
                lancerPoste();
            }, { rootMargin: '1200px 0px' });
            observateurPoste.observe(postes[0]);
        };
        var posteAuRepos = function () {
            if (window.requestIdleCallback) window.requestIdleCallback(preparerPoste, { timeout: 900 });
            else window.setTimeout(preparerPoste, 120);
        };
        // Poste en haut de l'écran à l'ouverture : lancé tout de suite, pour arriver avec le reste de la page.
        if (postes[0].getBoundingClientRect().top < window.innerHeight) lancerPoste();
        else if (document.readyState === 'complete') posteAuRepos();
        else window.addEventListener('load', posteAuRepos);
    }

    // Le bouton n'apparaît que s'il y a quelque chose à arrêter (la vapeur de la tasse en 3D et le défilement du poste comptent).
    if (bouton && !reduit && (dessins.length || gestes.length || scenes3d.length || postes.length)) {
        bouton.hidden = false;
        bouton.addEventListener('click', function () {
            var arretees = !document.documentElement.classList.contains('ambiance-coupee');
            appliquer(arretees);
            ecrireChoix(arretees);
        });
    }

    // Questions : une question ouverte par un lien direct (questions.html#…) se déplie d'elle-même.
    function ouvrirCible() {
        var cible = location.hash && document.getElementById(location.hash.slice(1));
        if (cible && cible.tagName === 'DETAILS') cible.open = true;
    }
    window.addEventListener('hashchange', ouvrirCible);
    ouvrirCible();

    // Vidéo de présentation (accueil) : une affiche dessinée la couvre ; un clic la retire et lance la lecture.
    // Sans ce script, l'affiche reste cachée et la vidéo garde ses commandes habituelles.
    Array.prototype.forEach.call(document.querySelectorAll('[data-film]'), function (affiche) {
        var video = affiche.parentNode.querySelector('video');
        if (!video) return;
        video.controls = false;
        affiche.hidden = false;
        affiche.addEventListener('click', function () {
            affiche.hidden = true;
            video.controls = true;
            var lecture = video.play();
            if (lecture && lecture.catch) lecture.catch(function () { /* lecture refusée : les commandes restent là */ });
            video.focus();
        });
        video.addEventListener('ended', function () {
            video.controls = false;
            affiche.hidden = false;
            affiche.focus();
        });
    });

    // Boutons de copie en un clic (page contact) : actifs uniquement quand le presse-papiers du navigateur est disponible.
    if (navigator.clipboard && navigator.clipboard.writeText) {
        Array.prototype.forEach.call(document.querySelectorAll('[data-copier]'), function (bouton) {
            var texteOriginal = bouton.textContent;
            var texteCopie = bouton.getAttribute('data-copie') || 'Copié';
            var minuteur = null;

            bouton.hidden = false;
            bouton.addEventListener('click', function () {
                var valeur = bouton.getAttribute('data-copier');
                if (!valeur) return;
                navigator.clipboard.writeText(valeur).then(function () {
                    bouton.textContent = texteCopie;
                    if (minuteur) clearTimeout(minuteur);
                    minuteur = setTimeout(function () {
                        bouton.textContent = texteOriginal;
                    }, 2500);
                }).catch(function () {});
            });
        });
    }
})();

/* Bandeau des démonstrations (page Exemples) : flèches précédent / suivant qui décalent d'un site, barre de progression. */
(function () {
    var piste = document.getElementById('p4-piste');
    if (!piste) return;
    var barre = document.querySelector('.p4-progres__barre');
    var prec = document.querySelector('[data-p4="precedent"]');
    var suiv = document.querySelector('[data-p4="suivant"]');
    var calme = window.matchMedia('(prefers-reduced-motion: reduce)');

    function maj() {
        var max = piste.scrollWidth - piste.clientWidth;
        var part = piste.clientWidth / piste.scrollWidth;
        var pos = max > 0 ? piste.scrollLeft / max : 0;
        if (barre) {
            barre.style.transform = 'translateX(' + (pos * (1 / part - 1) * 100).toFixed(2) + '%) scaleX(' + part.toFixed(4) + ')';
        }
        if (prec) prec.disabled = piste.scrollLeft < 4;
        if (suiv) suiv.disabled = piste.scrollLeft > max - 4;
    }

    function pas() {
        var carte = piste.querySelector('.p4-piste__item');
        if (!carte) return piste.clientWidth * 0.8;
        var gap = parseFloat(getComputedStyle(piste.firstElementChild).columnGap) || 0;
        return carte.getBoundingClientRect().width + gap;
    }

    function aller(sens) {
        piste.scrollBy({ left: sens * pas(), behavior: calme.matches ? 'auto' : 'smooth' });
    }

    if (prec) prec.addEventListener('click', function () { aller(-1); });
    if (suiv) suiv.addEventListener('click', function () { aller(1); });
    piste.addEventListener('scroll', maj, { passive: true });
    window.addEventListener('resize', maj, { passive: true });
    maj();
})();
