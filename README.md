# cafetier-suisse
Quiz pour Cafetier 


## Refonte Study Lab · 18 décembre 2026 (branche `redesign`)

Interface commune avec les apps LSS, IAM et Quiz-TA : barre latérale sur ordinateur, onglets en bas sur iPhone, mode clair et sombre, tableau de bord (reprise du syllabus, fiches maîtrisées, QCM, dernier examen blanc par thème). Un écran de présentation précède l'examen par thèmes. Le chronomètre reste visible en haut de l'écran, et Soumettre reste fixé en bas sur iPhone. Les données (syllabus.json, quiz_themes_1_a_5_complet.json) et les clés de stockage sont inchangées. Comme Quiz-TA, publié sur la même origine, utilise aussi les clés examHistory et markedQuestions, le tableau de bord et les questions marquées n'affichent plus que les entrées du cafetier, sans rien effacer.
