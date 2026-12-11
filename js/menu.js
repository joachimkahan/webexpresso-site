// menu.js : sur téléphone, les pages du site s'ouvrent par le bouton « Menu ». Chargé juste après l'en-tête, pour que la page ne saute pas.
(function () {
    'use strict';
    var entete = document.querySelector('.entete');
    var bouton = entete && entete.querySelector('.menu-bouton');
    if (!bouton) return;

    var mot = bouton.querySelector('.menu-bouton__mot');
    var motOuvrir = mot.textContent;
    var motFermer = mot.getAttribute('data-ferme');
    document.documentElement.classList.add('menu-tiroir');

    function ouvrir(etat) {
        entete.classList.toggle('entete--ouvert', etat);
        bouton.setAttribute('aria-expanded', etat ? 'true' : 'false');
        mot.textContent = etat ? motFermer : motOuvrir;
    }
    function estOuvert() { return entete.classList.contains('entete--ouvert'); }

    bouton.addEventListener('click', function () { ouvrir(!estOuvert()); });
    // Un appui sur le voile (l'en-tête lui-même) ou sur une page de la liste referme.
    entete.addEventListener('click', function (e) {
        if (e.target === entete || e.target.closest('.menu a')) ouvrir(false);
    });
    document.addEventListener('keydown', function (e) {
        if (e.key !== 'Escape' || !estOuvert()) return;
        ouvrir(false);
        bouton.focus();
    });
    entete.addEventListener('focusout', function (e) {
        if (e.relatedTarget && !entete.contains(e.relatedTarget)) ouvrir(false);
    });
    window.addEventListener('resize', function () { if (window.innerWidth >= 820) ouvrir(false); }, { passive: true });
    window.addEventListener('pageshow', function () { ouvrir(false); });
})();
