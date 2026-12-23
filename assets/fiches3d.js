/* Fiches courtes du monde 2 (atelier 3D).
   Une fiche = ce qui s'affiche à côté d'un objet. Les fiches complètes restent dans index.html (data-page).
   tab : onglet allumé dans la barre · parent : liste où ramène le bouton retour · page : fiche complète du portfolio
   photo : [fichier, légende, cadrage] avec cadrage = 'carre' (photo en hauteur) ou 'entier' (rien n'est coupé) */
window.FICHES3D = {
  academiques: {
    tab: 'academiques', page: 'academiques', titre: 'Projets académiques',
    texte: 'Mes projets de BUT 1 et de BUT 2. Cliquez sur un projet : la caméra va sur sa maquette.',
    liste: [
      ['p-ultrason', 'sae302-boitier-face.jpg', 'Mesure par ultrasons', 'BUT 2 · en cours'],
      ['p-bip', 'bip-suiveur.jpg', 'Suiveur solaire et onduleur', 'BUT 2 · BIP 2026'],
      ['p-cachan', 'oscillo-bot.jpg', "L'oscillo bot", 'BUT 1 · 7e sur 38 à Cachan'],
      ['p-escape', 'escape-finale-robots.jpg', 'Escape Race', 'BUT 1 · 1er prix'],
      ['p-thermo', 'thermo-prototype.jpg', 'Thermomètre numérique', 'BUT 1']
    ]
  },
  perso: {
    tab: 'perso', page: 'perso', titre: 'Projets personnels',
    texte: "Ce que je construis en dehors des cours. Cliquez sur un projet pour l'approcher.",
    liste: [
      ['p-ipod', 'maquette-ipod.jpg', 'iPod OK Computer Edition', 'ESP32-S3 · depuis 2026'],
      ['p-domostore', 'domostore-finale.jpg', 'Domostore', 'Lycée · 3e prix académique'],
      ['p-fablab', 'maquette-fablab.jpg', "FabLab de l'IUT", 'PCB et impression 3D']
    ]
  },
  'p-ultrason': {
    tab: 'academiques', parent: 'academiques', page: 'p-ultrason', titre: 'Mesure par ultrasons',
    texte: "Du capteur jusqu'à une page web : on envoie une salve d'ultrasons et on chronomètre son trajet.",
    chiffres: [['40 kHz', 'porteuse'], ['±1,5 cm', 'de 5 à 190 cm'], ['Binôme', 'avec Yanni Kadir']],
    photo: ['sae302-boitier-face.jpg', 'Le boîtier imprimé en 3D, avec le capteur en façade'],
    points: ['La chaîne marche avec un module SRF04 du commerce : microcontrôleur, liaison série, Raspberry Pi, page web.',
      'Nos cartes émetteur et récepteur, conçues sous KiCad, fonctionnent aussi.',
      "Il reste à ajouter un 2e étage d'amplification pour remplacer le SRF04."],
    liens: [['https://github.com/nassim78belabed-gif/capteur-ultrason-connecte', 'Code sur GitHub']]
  },
  'p-bip': {
    tab: 'academiques', parent: 'academiques', page: 'p-bip', titre: 'Suiveur solaire et onduleur',
    texte: "Un bras robot qui tourne un panneau solaire vers la lumière, et un onduleur 50 Hz, en une semaine internationale.",
    chiffres: [['5 jours', 'en Scrum'], ['162 mJ', '4e en énergie récupérée'], ['Scrum Master', 'et code Arduino']],
    photo: ['bip-suiveur.jpg', 'Le bras oriente le panneau vers la lampe'],
    points: ['Meilleure MLI de la compétition pour l\'onduleur.',
      'Quatre photorésistances et un PID par axe pour suivre la lumière.',
      'Équipe de 5, avec des étudiants de Belgique et d\'Italie.'],
    liens: [['https://github.com/nassim78belabed-gif/bip-solar-tracker-inverter', 'Code sur GitHub'], ['https://youtu.be/KfVoLzdZzy4', 'Film du projet']]
  },
  'p-cachan': {
    tab: 'academiques', parent: 'academiques', page: 'p-cachan', titre: "L'oscillo bot",
    texte: 'Un robot qui suit une ligne et enchaîne des missions, pour les Rencontres Robotiques de Cachan.',
    chiffres: [['7e / 38', 'équipes'], ['11', 'missions validées'], ['3', 'étudiants']],
    photo: ['oscillo-bot.jpg', "L'oscillo bot vu de dessus, pendant la compétition"],
    points: ['Arduino Mega, 8 capteurs infrarouges et régulation PID.',
      'Chaque parcours est une « partition » : une liste d\'étapes que le robot exécute.',
      'Ma partie : presque tout le matériel, et les premiers tests avec l\'équipe.'],
    liens: [['https://github.com/nassim78belabed-gif/oscillo-bot', 'Code sur GitHub']]
  },
  'p-escape': {
    tab: 'academiques', parent: 'academiques', page: 'p-escape', titre: 'Escape Race',
    texte: "Un robot autonome en matériaux recyclés, qui doit sortir le plus vite possible d'une zone pleine d'obstacles.",
    chiffres: [['1er prix', 'Escape Race 2026', 1], ['2', 'capteurs à ultrasons'], ['4', 'étudiants']],
    photo: ['escape-finale-robots.jpg', 'Les robots des équipes, en matériaux de récupération'],
    points: ['Obstacle à moins de 20 cm : il recule et tourne.',
      "Mur trop proche à gauche : il corrige sans s'arrêter, donc il gagne du temps.",
      'Ma partie : toute la technique, de la conception à la programmation.'],
    liens: [['https://github.com/nassim78belabed-gif/escape-race', 'Code sur GitHub']]
  },
  'p-thermo': {
    tab: 'academiques', parent: 'academiques', page: 'p-thermo', titre: 'Thermomètre numérique',
    texte: 'Un thermomètre à afficheurs 7 segments, sans microcontrôleur : tout est fait avec des composants.',
    chiffres: [['0 à 60 °C', 'au degré près'], ['9 V', 'sur pile'], ['5', 'étages']],
    photo: ['thermo-prototype.jpg', "Le prototype sur plaque d'essai, étage par étage"],
    points: ['Capteur LM335, ampli soustracteur, convertisseur, mémoire EEPROM, afficheurs.',
      'À 0 °C, le capteur sort déjà 2,73 V : l\'ampli retire ce décalage.',
      'Chaque étage a été câblé et testé avant le suivant.']
  },
  'p-ipod': {
    tab: 'perso', parent: 'perso', page: 'p-ipod', titre: 'iPod OK Computer Edition',
    texte: 'Un iPod Classic refait de zéro : il lit des MP3 sur carte SD et affiche les pochettes.',
    chiffres: [['≈ 33 €', 'de composants'], ['2,4"', 'écran couleur'], ['ESP32-S3', 'microcontrôleur']],
    photo: ['ipod-prototype.jpg', "Essai de placement, rien n'est encore soudé"],
    points: ["Il fonctionne sur plaque d'essai : lecture, transfert par Wi-Fi et nouvelle interface avec Cover Flow.",
      "J'ai câblé le montage, conçu le PCB et le boîtier. Le firmware est développé avec l'aide de Claude Code.",
      'La suite : souder le prototype, corriger le PCB, puis ajouter la batterie.'],
    liens: [['https://github.com/nassim78belabed-gif/ipod-ok-computer', 'Projet sur GitHub']]
  },
  'p-domostore': {
    tab: 'perso', parent: 'perso', page: 'p-domostore', titre: 'Domostore',
    texte: "Un volet roulant connecté, qui s'ouvre et se ferme tout seul selon la luminosité.",
    chiffres: [['3e prix', 'académique, 2025', 1], ['ESP32', 'et Home Assistant'], ['4', 'élèves']],
    photo: ['domostore-finale.jpg', 'Remise des prix à CentraleSupélec, 6 mai 2025'],
    points: ['Ouvert sous 1 000 lux, fermé au-dessus de 20 000 lux.',
      'Commande à distance : ouvrir, fermer, stop.',
      "Ma partie : tout l'embarqué, la domotique et les impressions 3D."],
    liens: [['https://github.com/nassim78belabed-gif/domostore', 'Code sur GitHub']]
  },
  'p-fablab': {
    tab: 'perso', parent: 'perso', page: 'p-fablab', titre: "FabLab de l'IUT",
    texte: "L'endroit où je passe le plus de temps à l'IUT en dehors des cours.",
    points: ['Je grave des PCB sur la LPKF ProtoMat, en simple ou double face.',
      "J'imprime des pièces en 3D pour mes projets et ceux des autres.",
      'J\'aide au fonctionnement du FabLab quand je peux.']
  },
  experience: {
    tab: 'experience', page: 'experience', titre: "Tir à l'arc et engagements",
    texte: "9 ans de compétition à l'arc classique, à l'AS Poissy Tir à l'arc.",
    chiffres: [['16 podiums', 'sur 24 compétitions', 1], ['4 victoires', 'en 3 saisons', 1], ['205e', 'national U21, 2026']],
    photo: ['tir-duel-cibles.jpg', 'En plein duel, championnat régional, Villejuif, 7 février 2026'],
    points: ["Encadrant fédéral bénévole : j'enseigne les bases et la sécurité à environ 10 archers.",
      "Rédacteur de L'Arche, le journal du lycée : mon article sur le stress des archers a fait la une.",
      "Élu lycéen : éco-délégué et membre du conseil d'administration de la Maison des lycéens."]
  },
  medaille: {
    tab: 'experience', parent: 'experience', page: 'experience', titre: 'Champion des Yvelines',
    texte: 'Championnat départemental Beursault, catégorie U21, à Hardricourt en avril 2026.',
    photo: ['tir-podium-beursault.jpg', 'Sur la première marche, avril 2026', 'carre'],
    points: ['1er U21 au championnat régional universitaire, en décembre 2025.',
      'Récompensé aux Espoirs du sport par la Ville de Poissy, le 11 décembre 2026.']
  },
  canada: {
    tab: 'accueil', titre: 'Cap sur le Québec',
    texte: "Je pars un semestre au Cégep Édouard-Montpetit, à Longueuil, pour le semestre 4 de mon BUT GEII.",
    etapes: [['Janvier à début juin 2027', 'Échange au Québec', 1], ['Dès mi-juin 2027', 'Stage de 8 semaines minimum'], ['Dès septembre 2027', 'Alternance en BUT 3']],
    note: 'Je cherche le stage et l\'alternance en électronique, systèmes embarqués ou IA.',
    action: ['#contact', 'Me contacter']
  },
  cv: {
    tab: 'cv', page: 'cv', titre: 'Mon CV',
    texte: 'BUT GEII, parcours Électronique et systèmes embarqués, à l\'IUT de Vélizy-Rambouillet (2025-2028).',
    fiches: [['Embarqué', 'ESP32, Arduino, Raspberry Pi, 8051 en C'], ['Électronique', 'KiCad, LTspice, analogique et numérique'],
      ['Programmation', 'C, C++, Python, Matlab, LabVIEW'], ['Fabrication', 'Fusion 360, SolidWorks, impression 3D, gravure de PCB'],
      ['Langues', 'Français, anglais B1'], ['Au mur', 'Formations et prix', '#certifs']],
    action: ['assets/cv-nassim-belabed.pdf', 'Télécharger le CV (PDF)', 1]
  },
  certifs: {
    tab: 'cv', titre: 'Formations et prix',
    texte: 'Ce que j\'ai accroché au mur : deux formations en ligne et un prix.',
    fiches: [['Claude Academy (Anthropic) · septembre 2026', 'Claude Code 101 : vérifier', 'https://academy.claude.com/verify/c43023cdd3af2f0b167e8c428ac27e1b'],
      ['Claude Academy (Anthropic) · septembre 2026', 'Claude 101 : vérifier', 'https://academy.claude.com/verify/1cea9bfdb9d62f94ad1d2ea32430078b'],
      ['Olympiades des Sciences de l\'Ingénieur · mai 2025', '3e prix académique : voir Domostore', '#p-domostore']]
  },
  contact: {
    tab: 'contact', titre: 'Me contacter',
    texte: 'Pour un stage, une alternance, ou juste parler d\'un projet.',
    fiches: [['Mail', 'nassim78belabed@gmail.com', 'mailto:nassim78belabed@gmail.com'],
      ['LinkedIn', 'linkedin.com/in/nassim-belabed', 'https://www.linkedin.com/in/nassim-belabed/'],
      ['GitHub', 'github.com/nassim78belabed-gif', 'https://github.com/nassim78belabed-gif']]
  }
};
