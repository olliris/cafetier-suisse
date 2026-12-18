let quiz = [];

// Load quiz questions from questions.json
fetch("quiz_themes_1_a_5_complet.json")
  .then(response => {
    if (!response.ok) throw new Error("Chargement des quiz impossible");
    return response.json();
  })
  .then(data => {
    // Normalise "correct" en tableau (accepte 2 ou [2] dans le JSON)
    quiz = data.map(q => ({ ...q, correct: Array.isArray(q.correct) ? q.correct : [q.correct] }));
    renderHome();
  })
  .catch(error => {
    console.error("Error loading quiz questions:", error);
    document.querySelector(".quiz-container p").textContent = "Impossible de charger les quiz. Rechargez la page pour réessayer.";
  });

let currentQuestion = 0;
let score = 0;
let mode = '';
let numQuestions = 90;
let shuffledQuiz = [];
let examHistory = JSON.parse(localStorage.getItem('examHistory')) || [];
let markedQuestions = JSON.parse(localStorage.getItem('markedQuestions')) || [];
let exerciseResults = JSON.parse(localStorage.getItem('exerciseResults')) || {};
let questionResults = JSON.parse(localStorage.getItem('questionResultsV1')) || {};
let currentRangeKey = ''; // Pour suivre la plage actuelle

// Sources : PCTN, Directives §§4.3, 8.1, 13.1 et 13.3.
// Effectifs de questions pédagogiques ; pondérations au milieu des fourchettes officielles.
const REAL_EXAM = [
  {title:"Thème 1 — Cadre légal genevois", minutes:30, count:15, groups:[{label:"Cadre légal", weight:100, modules:["1"]}]},
  {title:"Thème 2 — Autres lois et métiers", minutes:75, count:30, groups:[
    {label:"Alcool et dépendances",weight:20,modules:["2","3"]},
    {label:"Cuisine, service et boissons",weight:20,modules:["4","5"]},
    {label:"Incendie et premiers secours",weight:20,modules:["6","7"]},
    {label:"Santé et sécurité au travail",weight:20,modules:["8"]},
    {label:"Environnement",weight:20,modules:["9"]}]},
  {title:"Thème 3 — Sécurité et hygiène alimentaires",minutes:40,count:20,groups:[{label:"Hygiène alimentaire",weight:100,modules:["10"]}]},
  {title:"Thème 4 — Droit général et du travail",minutes:100,count:30,groups:[
    {label:"Salaire et assurances sociales",weight:20,kind:"salary"},
    {label:"Calcul du salaire (classement pédagogique)",weight:30,kind:"calculation"},
    {label:"Droit du travail",weight:30,modules:["13"]},
    {label:"Droit général",weight:20,modules:["14"]}]},
  {title:"Thème 5 — Comptabilité",minutes:45,count:20,groups:[
    {label:"Bases comptables et TVA",weight:50,kind:"accounting"},
    {label:"Gestion de l'entreprise (banque disponible)",weight:50,kind:"management"}]}
];
let examSubmitted = false, examThemeIndex = 0, examThemeResults = [];
let examTimer = null, examDeadline = 0;

function clearExamTimer() {
  if (examTimer !== null) clearInterval(examTimer);
  examTimer = null;
}
function examGrade(percentage) {
  return Math.round((1 + percentage * 5 / 100) * 2) / 2;
}
function isSalaryCalculation(q) {
  return /calcul|calculez|salaire brut journalier|salaire journalier/i.test(q.question);
}
function matchesExamGroup(q, group) {
  var key = getChapterKey(q);
  var module = key ? key.split(".")[0] : "";
  if (group.modules) return group.modules.includes(module);
  if (group.kind === "salary") return ["11","12"].includes(module) && !isSalaryCalculation(q);
  if (group.kind === "calculation") return ["11","12"].includes(module) && isSalaryCalculation(q);
  if (group.kind === "management") return key === "15.1";
  if (group.kind === "accounting") return ["15","16"].includes(module) && key !== "15.1";
  return false;
}
function pickExamQuestions(theme) {
  var previous;
  try { previous = new Set(JSON.parse(localStorage.getItem("previousExamTheme" + examThemeIndex)) || []); }
  catch(error) { previous = new Set(); }
  var used = new Set(), picked = [];
  theme.groups.forEach(function(group) {
    var pool = quiz.filter(function(q) { return matchesExamGroup(q, group) && !used.has(q.question); });
    pool = Array.from(new Map(pool.map(function(q) { return [q.question,q]; })).values());
    var count = Math.min(pool.length, Math.round(theme.count * group.weight / 100));
    if (!count) throw new Error("Matière absente : " + group.label);
    var fresh = shuffle(pool.filter(function(q) { return !previous.has(q.question); }));
    var old = shuffle(pool.filter(function(q) { return previous.has(q.question); }));
    fresh.concat(old).slice(0,count).forEach(function(q) {
      used.add(q.question);
      picked.push({...q, examGroup:group.label, examPoints:group.weight / count});
    });
  });
  picked = shuffle(picked);
  localStorage.setItem("previousExamTheme" + examThemeIndex, JSON.stringify(picked.map(function(q) { return q.question; })));
  return picked;
}
function showExamIntro() {
  window.scrollTo(0,0);
  hideAll();
  setNav("exam");
  var total = REAL_EXAM.reduce(function(a, t) { return a + t.minutes; }, 0);
  var html = "<div class='kpis'><div class='kpi'><span>Thèmes</span><strong>" + REAL_EXAM.length + "</strong><small>enchaînés l'un après l'autre</small></div><div class='kpi'><span>Durée totale</span><strong>" + total + " min</strong><small>chronomètre par thème</small></div><div class='kpi'><span>Réussite</span><strong>4 / 6</strong><small>dans chaque thème</small></div></div>";
  html += "<section class='panel'><h2>Déroulement</h2><div class='themelist'>";
  REAL_EXAM.forEach(function(t, i) {
    html += "<div class='themerow'><span>" + (i + 1) + "</span><div><b>" + t.title + "</b><small>" + t.count + " questions · " + t.minutes + " min · " + t.groups.map(function(g) { return g.label + " " + g.weight + " %"; }).join(" · ") + "</small></div></div>";
  });
  html += "</div><p class='muted'>Questions d'entraînement issues de ta banque, avec un nombre de questions non officiel. La correction apparaît à la fin de chaque thème.</p><div class='actions'><button class='primary' onclick='startExam()'>Commencer l'examen</button><button onclick='goBackToHome()'>Retour</button></div></section>";
  document.getElementById("examIntroContent").innerHTML = html;
  document.getElementById("examIntroPage").classList.remove("hidden");
}

function startExam() {
  if (!quiz.length) { alert("Les questions ne sont pas encore chargées."); return; }
  examThemeIndex = 0;
  examThemeResults = [];
  startExamTheme();
}
function startExamTheme() {
  clearExamTimer();
  mode = "exam"; examSubmitted = false; currentQuestion = 0; score = 0;
  var theme = REAL_EXAM[examThemeIndex];
  try { shuffledQuiz = pickExamQuestions(theme); }
  catch(error) { alert(error.message); return; }
  numQuestions = shuffledQuiz.length;
  hideAll();
  document.getElementById("game").classList.remove("hidden");
  document.getElementById("score").classList.remove("hidden");
  document.getElementById("feedback").classList.add("hidden");
  var back = document.getElementById("backButton");
  if (back) back.remove();
  showQuestions();
  var notice = document.createElement("div");
  var title = document.createElement("h2"); title.textContent = theme.title;
  notice.appendChild(title);
  var info = document.createElement("p");
  info.textContent = numQuestions + " questions d'entraînement · " + theme.minutes + " min. Nombre non officiel. QCM issus de votre banque ; les champs libres et exercices complets de calcul ne sont pas reproduits.";
  notice.appendChild(info);
  var limits = document.createElement("p");
  limits.textContent = "Pondérations : " + theme.groups.map(function(g) { return g.label + " " + g.weight + "%"; }).join(" · ") +
    ". Correspondance des matières adaptée à la numérotation de votre cours ; couverture à vérifier pour le concordat sécurité, le calcul salarial et la gestion.";
  notice.appendChild(limits);
  var sources = document.createElement("p");
  sources.innerHTML = '<a href="https://www.ge.ch/document/7365/annexe/file/729513" target="_blank" rel="noopener">Directives PCTN</a> · <a href="https://www.ge.ch/document/7347/telecharger" target="_blank" rel="noopener">Pondérations PCTN</a>';
  notice.appendChild(sources);
  var oldTimer = document.getElementById("examCountdown"); if (oldTimer) oldTimer.remove();
  var timer = document.createElement("p"); timer.id = "examCountdown"; timer.setAttribute("role","timer");
  document.getElementById("questions").prepend(notice);
  // Hors du bloc d'en-tête pour rester visible en haut de l'écran pendant tout le thème.
  document.getElementById("game").insertBefore(timer, document.getElementById("questions"));
  examDeadline = Date.now() + theme.minutes * 60000;
  function tick() {
    var seconds = Math.max(0,Math.ceil((examDeadline-Date.now())/1000));
    timer.textContent = "Temps restant : " + Math.floor(seconds/60) + ":" + String(seconds%60).padStart(2,"0");
    if (!seconds && !examSubmitted) endExam();
  }
  tick(); examTimer = setInterval(tick,1000);
  setSession(true);
  window.scrollTo(0,0);
}

// Mélange équitable (Fisher-Yates) sans modifier le tableau d'origine
function shuffle(array) {
  var copy = array.slice();
  for (var i = copy.length - 1; i > 0; i--) {
    var j = Math.floor(Math.random() * (i + 1));
    var tmp = copy[i]; copy[i] = copy[j]; copy[j] = tmp;
  }
  return copy;
}

function chooseExerciseRange() {
  window.scrollTo(0,0);
  if (!quiz.length) { alert("Les questions ne sont pas encore chargées."); return; }
  setNav("qcm");
  hideAll();
  document.getElementById("exerciseRangePage").classList.remove("hidden");

  var markedRow = document.getElementById("exerciseMarkedRow");
  var markedCount = ownMarked().length;
  markedRow.innerHTML = "";
  var markedBtn = document.createElement("button");
  markedBtn.className = "exercise-marked-btn";
  var flagSpan = document.createElement("span");
  flagSpan.textContent = "⚑";
  flagSpan.style.marginRight = "6px";
  flagSpan.style.color = markedCount > 0 ? "red" : "#555";
  markedBtn.appendChild(flagSpan);
  markedBtn.appendChild(document.createTextNode("Questions Marquées"));
  if (markedCount > 0) {
    var countSpan = document.createElement("span");
    countSpan.className = "marked-count";
    countSpan.textContent = " (" + markedCount + ")";
    markedBtn.appendChild(countSpan);
  }
  markedBtn.onclick = function() { showMarkedQuestions(); };
  markedRow.appendChild(markedBtn);
  var sep = document.createElement("p");
  sep.className = "exercise-section-label";
  sep.textContent = quiz.length + " questions disponibles. Le bouton du module lance toutes ses questions, y compris les quiz finaux. Les boutons de chapitres lancent uniquement le chapitre choisi. Barre verte : questions répondues / total ; score : bonnes réponses / total, questions non faites incluses.";
  markedRow.appendChild(sep);

  var exerciseRangeOptions = document.getElementById("exerciseRangeOptions");
  exerciseRangeOptions.innerHTML = "";

  getSyllabusWithQuestions().forEach(function(theme) {
    var themeTitle = document.createElement("h3");
    themeTitle.className = "exercise-theme-title";
    themeTitle.textContent = theme.title + " — " + theme.groups.reduce(function(total, group) { return total + group.questions.length; }, 0) + " questions";
    exerciseRangeOptions.appendChild(themeTitle);

    theme.groups.forEach(function(group) {
      exerciseRangeOptions.appendChild(
        createExerciseButton(group.title + " · Toutes les questions du module", group.questions, "group-" + group.key, "exercise-range-btn exercise-theme-btn")
      );
      group.chapters.forEach(function(ch) {
        exerciseRangeOptions.appendChild(
          createExerciseButton((ch.key.endsWith(".final") ? "Quiz final du module" : ch.key.endsWith(".general") ? "Questions générales du module" : "Chapitre " + ch.key), ch.questions, "chapter-" + ch.key, "exercise-range-btn")
        );
      });
    });
  });
}

// Plan du cours : thèmes → blocs de modules.
// Chaque question est rangée selon le numéro de module au début de son texte : "4.1.3. ..." → module 4, chapitre 4.1.
// Pour ajouter un module, il suffit d'ajouter ses questions numérotées dans questions.json.
const SYLLABUS = [
  { title: "Thème 1", groups: [
    { title: "Module 1 : Loi sur la restauration, le débit de boissons, l'hébergement et le divertissement (LRDBHD) et son règlement d'exécution (RRDBHD)", modules: ["1"] }
  ]},
  { title: "Thème 2", groups: [
    { title: "Modules 2, 3, 6 et 7 : Loi sur l'alcool, Alcool au volant/Drogues, Prévention incendies et Premiers secours", modules: ["2", "3", "6", "7"] },
    { title: "Module 4 Cuisine et Module 5 Service et Boissons", modules: ["4", "5"] },
    { title: "Module 8 Santé Sécurité au travail et Module 9 Déchets et aspects environnementaux", modules: ["8", "9"] }
  ]},
  { title: "Thème 3", groups: [
    { title: "Module 10 : Sécurité et hygiène alimentaire", modules: ["10"] }
  ]},
  { title: "Thème 4", groups: [
    { title: "Modules 11 et 12 : Assurances sociales et salaires", modules: ["11", "12"] },
    { title: "Module 13 : Droit du travail", modules: ["13"] },
    { title: "Module 14 : Connaissance générale du droit", modules: ["14"] }
  ]},
  { title: "Thème 5", groups: [
    { title: "Modules 15 et 16 : Comptabilité", modules: ["15", "16"] }
  ]}
];

// Numéro de chapitre lu au début de la question : "4.1.3. ..." → "4.1"
function getChapterKey(q) {
  var match = q.question.match(/^\s*(\d+)\.(\d+)\.\d+/);
  if (match) return match[1] + "." + match[2];
  // Numérotation courte : "2.1. Texte" signifie module 2, question 1.
  var shortMatch = q.question.match(/^\s*(\d+)\.\d+\.?\s+/);
  if (shortMatch) return shortMatch[1] + ".general";
  // Les quiz finaux indiquent leur module/chapitre entre crochets.
  var finalMatch = q.question.match(/^Final\s+M[^[]*\[(\d+)(?:\.(\d+))?(?:\.\d+)*\]/i);
  return finalMatch ? finalMatch[1] + "." + (finalMatch[2] || "final") : null;
}

// Regroupe les questions par chapitre, dans l'ordre du fichier
function groupByChapter(questions) {
  var chapters = [];
  questions.forEach(function(q) {
    var key = getChapterKey(q);
    var chapter = chapters.find(function(c) { return c.key === key; });
    if (!chapter) { chapter = { key: key, questions: [] }; chapters.push(chapter); }
    chapter.questions.push(q);
  });
  return chapters;
}

// Associe les questions au plan du cours ; les thèmes et blocs sans questions sont masqués
function getSyllabusWithQuestions() {
  var used = new Set();
  var result = SYLLABUS.map(function(theme) {
    var moduleGroups = theme.groups.flatMap(function(group) {
      if (group.modules.join("-") === "11-12") return [group];
      return group.modules.map(function(module) {
        return { title: group.modules.length === 1 ? group.title : "Module " + module + " — " + group.title.replace(/^Modules?[^:]*:\\s*/, ""), modules: [module] };
      });
    });
    moduleGroups.sort(function(a, b) { return Number(a.modules[0]) - Number(b.modules[0]); });
    var groups = moduleGroups.map(function(group) {
      var questions = quiz.filter(function(q) {
        var key = getChapterKey(q);
        return key && group.modules.includes(key.split(".")[0]);
      });
      questions.forEach(function(q) { used.add(q); });
      return { title: group.title, key: group.modules.join("-"), questions: questions, chapters: groupByChapter(questions) };
    }).filter(function(group) { return group.questions.length > 0; });
    return { title: theme.title, groups: groups };
  }).filter(function(theme) { return theme.groups.length > 0; });

  // Questions sans numéro de module reconnu : regroupées à la fin pour ne jamais les perdre
  var others = quiz.filter(function(q) { return !used.has(q); });
  if (others.length) {
    result.push({ title: "Autres", groups: [{ title: "Autres questions", key: "autres", questions: others, chapters: [] }] });
  }
  return result;
}

// ── Syllabus : la théorie, classée selon le même plan que le QCM ──
// syllabus.json : thèmes, chapitres, modules et sections.
let syllabusChapters = null;
let syllabusPages = [];
let syllabusPosition = 0;

function syllabusButton(label, action, className) {
  var button = document.createElement("button");
  button.textContent = label;
  if (className) button.className = className;
  button.onclick = action;
  return button;
}
function showSyllabus() {
  window.scrollTo(0,0);
  hideAll();
  setNav("syllabus");
  document.getElementById("syllabusPage").classList.remove("hidden");
  if (syllabusChapters) { renderSyllabusPlan(); return; }
  var container = document.getElementById("syllabusContent");
  container.textContent = "Chargement des fiches…";
  fetch("syllabus.json?v=20261214", {cache:"no-cache"})
    .then(function(response) {
      if (!response.ok) throw new Error("Chargement impossible");
      return response.json();
    })
    .then(function(data) {
      if (!Array.isArray(data.themes)) throw new Error("Format du syllabus invalide");
      syllabusChapters = data;
      syllabusPages = [];
      data.themes.forEach(function(theme) {
        theme.chapitres.forEach(function(chapter) {
          chapter.modules.forEach(function(module) {
            syllabusPages.push({theme:theme,chapter:chapter,module:module});
          });
        });
      });
      renderSyllabusPlan();
    }).catch(function(error) {
      container.textContent = "Impossible de charger les fiches.";
      container.appendChild(syllabusButton("Réessayer",showSyllabus));
    });
}
const study = {q:"",filter:"",theme:"",open:new Set()};
function studyText(s){return s.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();}
function studyStatus(m){return localStorage.getItem("study:"+m.id)||"";}
function renderSyllabusPlan(){
  const root=document.getElementById("syllabusContent");
  root.innerHTML=`<div class="study-tools">
    <strong></strong><progress aria-label="Fiches maîtrisées"></progress>
    <input type="search" aria-label="Rechercher dans les fiches" placeholder="Rechercher un mot, une règle, un numéro…">
    <select aria-label="Thème"><option value="">Tous les thèmes</option></select>
    <select aria-label="État de révision"><option value="">Toutes les fiches</option><option value="warning">Avec point à vérifier</option><option value="review">À revoir</option><option value="new">Non étudiées</option><option value="done">Maîtrisées</option></select>
    <button>Effacer les filtres</button></div><p role="status"></p><div class="study-results"></div>`;
  const q=root.querySelector("input"),[theme,filter]=root.querySelectorAll("select"),results=root.lastElementChild;
  const done=syllabusPages.filter(p=>studyStatus(p.module)==="done").length;
  root.querySelector("strong").textContent=done+" / "+syllabusPages.length+" fiches maîtrisées";
  const bar=root.querySelector("progress"); bar.max=syllabusPages.length; bar.value=done;
  for(const t of syllabusChapters.themes) theme.add(new Option("Thème "+t.id+" · "+t.title,t.id));
  const last=syllabusPages.findIndex(p=>p.module.id===localStorage.getItem("syllabusLastPage"));
  if(last>=0) root.querySelector(".study-tools").append(syllabusButton("Reprendre la fiche "+syllabusPages[last].module.id,()=>openSyllabusPage(last),"study-resume"));
  function draw(){
    results.replaceChildren();
    const term=studyText(study.q.trim());
    let count=0;
    for(const t of syllabusChapters.themes){
      if(study.theme && t.id!==study.theme) continue;
      const group=document.createElement("div");
      for(const c of t.chapitres){
        const d=document.createElement("details"), summary=document.createElement("summary");
        d.append(summary);
        const key=t.id+"-"+c.id;
        d.open=!!(term||study.filter||study.open.has(key));
        d.ontoggle=()=>{if(d.isConnected&&!term&&!study.filter) d.open?study.open.add(key):study.open.delete(key);};
        for(const m of c.modules){
          const state=studyStatus(m);
          if(study.filter==="warning" ? !m.sections.some(s=>s.items.some(x=>x.type==="attention")) : study.filter && study.filter!==(state||"new")) continue;
          const i=syllabusPages.findIndex(p=>p.module===m);
          const p=syllabusPages[i];
          if(!p.lines) p.lines=[m.id+" "+m.title,c.title,t.title,...accountingLines(m.id),...m.intro,...m.sections.flatMap(s=>[s.title,...s.items.map(x=>x.text||x)])].map(x=>[x,studyText(x)]);
          const match=term && p.lines.find(x=>x[1].includes(term));
          if(term&&!match) continue;
          const b=syllabusButton((state==="done"?"✓ Maîtrisée · ":state?"À revoir · ":"")+m.id+" — "+m.title,()=>{study.open.add(key);openSyllabusPage(i);},"syllabus-entry");
          if(match && match!==p.lines[0]){
            const small=document.createElement("small"), start=Math.max(0,match[1].indexOf(term)-50);
            small.textContent=(start?"…":"")+match[0].slice(start,start+160)+(match[0].length>start+160?"…":"");
            b.append(small);
          }
          d.append(b); count++;
        }
        if(d.childElementCount>1){
          summary.textContent=c.title+" ("+(d.childElementCount-1)+")";
          group.append(d);
        }
      }
      if(group.childElementCount){
        const h=document.createElement("h3");h.textContent="Thème "+t.id+" · "+t.title;
        results.append(h,group);
      }
    }
    results.previousElementSibling.textContent=count?count+" fiche"+(count>1?"s":""):"Aucune fiche trouvée. Essaie un autre mot ou efface les filtres.";
  }
  function sync(){q.value=study.q; theme.value=study.theme;filter.value=study.filter;draw();}
  q.oninput=theme.onchange=filter.onchange=()=>{Object.assign(study,{q:q.value,theme:theme.value,filter:filter.value});draw();};
  root.querySelector("button").onclick=()=>{Object.assign(study,{q:"",theme:"",filter:""});sync();};
  sync(); window.scrollTo(0,0);
}

function syllabusNavigation() {
  var nav = document.createElement("nav");
  nav.className = "syllabus-navigation";
  nav.setAttribute("aria-label","Navigation des fiches");
  var prev = syllabusButton("← Précédent",function() {openSyllabusPage(syllabusPosition-1);});
  prev.disabled = syllabusPosition === 0;
  nav.appendChild(prev);
  nav.appendChild(syllabusButton("Sommaire",renderSyllabusPlan));
  var next = syllabusButton("Suivant →",function() {openSyllabusPage(syllabusPosition+1);});
  next.disabled = syllabusPosition === syllabusPages.length-1;
  nav.appendChild(next);
  return nav;
}
function appendSyllabusItems(parent,items) {
  var stack = [];
  (items || []).forEach(function(item) {
    var level = Math.max(0,Math.min(6,Number(item.level)||0));
    // Maintient les listes imbriquées et les étapes numérotées du fichier.
    if (!stack.length) level = 0;
    level = Math.min(level,stack.length);
    stack.length = Math.min(stack.length,level+1);
    var tag = item.ordered ? "OL":"UL";
    if (!stack[level] || stack[level].tagName !== tag) {
      var list = document.createElement(tag.toLowerCase());
      var host = level ? stack[level-1].lastElementChild : parent;
      if (!host) host = parent;
      host.appendChild(list); stack[level] = list;
    }
    var li = document.createElement("li");
    li.textContent = typeof item === "string" ? item : item.text;
    if(item.type==="attention"){
      li.className="study-warning";
      const label=document.createElement("strong");
      label.textContent="À vérifier avec le formateur";
      li.prepend(label);
    }
    stack[level].appendChild(li);
  });
}
function openSyllabusPage(index) {
  if (index<0 || index>=syllabusPages.length) return;
  syllabusPosition = index;
  var page = syllabusPages[index];
  localStorage.setItem("syllabusLastPage",page.module.id);
  var container = document.getElementById("syllabusContent");
  container.innerHTML = "";
  container.appendChild(syllabusNavigation());
  var path = document.createElement("p"); path.className = "syllabus-breadcrumb";
  path.textContent = "Thème " + page.theme.id + " · " + page.chapter.title + " · Fiche " + (index+1) + "/" + syllabusPages.length;
  container.appendChild(path);
  var title = document.createElement("h2");
  title.textContent = page.module.id + " — " + page.module.title;
  container.appendChild(title);
  const controls=document.createElement("div"); controls.className="study-actions";
  function update(){
    controls.replaceChildren();
    for(const [key,label] of [["review","À revoir"],["done","Maîtrisée"]]){
      const active=studyStatus(page.module)===key;
      const btn=syllabusButton((active?"✓ ":"")+label,()=>{
        localStorage.setItem("study:"+page.module.id,active?"":key);update();
      });
      btn.setAttribute("aria-pressed",active);controls.append(btn);
    }
  }
  update();container.append(controls);
  var article = document.createElement("article"); article.className = "syllabus-reader";
  appendSyllabusItems(article,page.module.intro);
  page.module.sections.forEach(function(section) {
    var block = document.createElement("section");
    var heading = document.createElement("h3"); heading.textContent = section.title;
    block.appendChild(heading);
    appendSyllabusItems(block,section.items);
    if(/compléments.*quiz/i.test(section.title)) block.className="study-quiz";
    article.appendChild(block);
  });
  const term=studyText(study.q.trim());
  if(term){
    const walker=document.createTreeWalker(article,NodeFilter.SHOW_TEXT), nodes=[];
    while(walker.nextNode()) nodes.push(walker.currentNode);
    for(const n of nodes){
      const pos=studyText(n.data).indexOf(term);
      if(pos<0) continue;
      const hit=n.splitText(pos);hit.splitText(Math.min(term.length,hit.length));
      const mark=document.createElement("mark");hit.replaceWith(mark);mark.append(hit);
    }
    const first=article.querySelector("mark");
    if(first) controls.append(syllabusButton("Voir le résultat ↓",()=>first.scrollIntoView({block:"center"})));
  }
  container.appendChild(accountingLessons[page.module.id] ? accountingView(page.module.id,article,controls) : article);
  container.appendChild(syllabusNavigation());
  window.scrollTo(0,0);
}

function createExerciseButton(label, questions, resultKey, className) {
  var button = document.createElement("button");
  button.className = className;
  var stats = getQuestionStats(questions);
  var title = document.createElement("span");
  title.textContent = label + " (" + questions.length + " q.)";
  var summary = document.createElement("span");
  summary.className = "exercise-progress-summary";
  summary.textContent = (stats.success + "% de réussite sur le total") +
    " · " + stats.answered + "/" + questions.length + " répondues";
  button.appendChild(title);
  button.appendChild(summary);
  button.appendChild(createProgressBar(stats, questions.length));
  button.onclick = function() { startExercise(questions, resultKey); };
  return button;
}

// Une question compte une seule fois ; une nouvelle tentative remplace son résultat.
function getQuestionStats(questions) {
  var answered = 0, correct = 0;
  questions.forEach(function(q) {
    if (Object.prototype.hasOwnProperty.call(questionResults, q.question)) {
      answered++;
      if (questionResults[q.question]) correct++;
    }
  });
  return { answered: answered, correct: correct,
    success: questions.length ? Math.round(correct / questions.length * 100) : 0 };
}

function createProgressBar(stats, total) {
  var bar = document.createElement("span");
  bar.className = "exercise-progress";
  bar.setAttribute("role", "progressbar");
  bar.setAttribute("aria-label", "Questions répondues");
  bar.setAttribute("aria-valuemin", "0");
  bar.setAttribute("aria-valuemax", String(total));
  bar.setAttribute("aria-valuenow", String(stats.answered));
  var fill = document.createElement("span");
  fill.className = "exercise-progress-fill";
  fill.style.width = (total ? stats.answered / total * 100 : 0) + "%";
  bar.appendChild(fill);
  return bar;
}

function recordQuestionResult(q, correct) {
  questionResults[q.question] = correct;
  localStorage.setItem("questionResultsV1", JSON.stringify(questionResults));
}

function renderExerciseProgress() {
  var element = document.getElementById("moduleProgress");
  if (!element) {
    element = document.createElement("div");
    element.id = "moduleProgress";
    document.getElementById("game").insertBefore(element, document.getElementById("questions"));
  }
  element.innerHTML = "";
  element.classList.toggle("hidden", mode !== "exercise");
  if (mode !== "exercise") return;
  var stats = getQuestionStats(shuffledQuiz);
  var summary = document.createElement("p");
  summary.textContent = (stats.success + "% de réussite sur le total") +
    " · " + stats.answered + "/" + numQuestions + " répondues";
  element.appendChild(summary);
  element.appendChild(createProgressBar(stats, numQuestions));
}

function startExercise(questions, resultKey) {
  mode = 'exercise';
  numQuestions = questions.length;
  shuffledQuiz = shuffle(questions);
  currentRangeKey = resultKey; // clé utilisée pour enregistrer le % de réussite

  hideAll();
  document.getElementById("game").classList.remove("hidden");
  currentQuestion = 0;
  score = 0;
  document.getElementById("score").classList.add("hidden");
  document.getElementById("feedback").classList.add("hidden");
  setSession(true);
  showQuestion();
}

function showMarkedQuestions() {
  shuffledQuiz = ownMarked();
  mode = 'flagged';
  currentQuestion = 0;
  numQuestions = shuffledQuiz.length;
  hideAll();
  document.getElementById("game").classList.remove("hidden");
  setSession(true);
  showQuestion();
}

function markQuestion(question) {
  const index = markedQuestions.findIndex(q => q.question === question.question);
  if (index === -1) {
    markedQuestions.push(question);
  } else {
    markedQuestions.splice(index, 1);
  }
  localStorage.setItem('markedQuestions', JSON.stringify(markedQuestions));
  const flagButton = Array.from(document.querySelectorAll(".flag-button")).find(button => button.dataset.question === question.question);
  if (flagButton) {
    const isMarked = markedQuestions.some(markedQ => markedQ.question === question.question);
    flagButton.classList.toggle("red", isMarked);
    flagButton.textContent = "⚑";
  }
}

function showQuestions() {
  renderExerciseProgress();
  const questionsDiv = document.getElementById("questions");
  questionsDiv.innerHTML = "";
  const quizToShow = shuffledQuiz;
  quizToShow.forEach((q, index) => {
    const questionDiv = document.createElement("div");
    questionDiv.classList.add("question");

    const flagAndQuestion = document.createElement("div");
    flagAndQuestion.classList.add("flag-and-question");

    const flagButton = document.createElement("button");
    flagButton.classList.add("flag-button");
    flagButton.setAttribute("data-question", q.question);
    const isMarked = markedQuestions.some(markedQ => markedQ.question === q.question);
    flagButton.classList.toggle("red", isMarked);
    flagButton.textContent = "⚑";
    flagButton.onclick = () => markQuestion(q);
    flagAndQuestion.appendChild(flagButton);

    const questionText = document.createElement("p");
    questionText.innerHTML = q.question.replace(/\n\n/g, '<br><br>').replace(/\n/g, '<br>');
    flagAndQuestion.appendChild(questionText);
    questionDiv.appendChild(flagAndQuestion);

    const answersDiv = document.createElement("div");
    answersDiv.classList.add("answers");
    q.answers.forEach((ans, ansIndex) => {
      const answerButton = document.createElement("button");
      answerButton.textContent = ans;
      answerButton.classList.add("answer-button");
      answerButton.onclick = () => selectAnswer(index, ansIndex, answerButton);
      answersDiv.appendChild(answerButton);
    });
    questionDiv.appendChild(answersDiv);

    if (mode === 'exam') {
      document.getElementById("endButton").classList.remove("hidden");
    }
    questionsDiv.appendChild(questionDiv);
  });
  document.getElementById("feedback").textContent = "";
  document.getElementById("score").textContent = `Score: ${score}/${numQuestions}`;
}

function showQuestion() {
  renderExerciseProgress();
  const questionsDiv = document.getElementById("questions");
  questionsDiv.innerHTML = "";

  // If no questions are available (for flagged mode)
  if (!shuffledQuiz.length) {
    questionsDiv.innerHTML = "<p>Aucune question disponible.</p>";

    const homeButton = document.createElement("button");
    homeButton.textContent = "Retour à l'accueil";
    homeButton.onclick = () => {
      goBackToHome();
      homeButton.remove();
    };
    questionsDiv.appendChild(homeButton);
    return;
  }

  if (currentQuestion >= numQuestions) {
    showFinalScore();
    return;
  }

  const q = shuffledQuiz[currentQuestion];
  const questionDiv = document.createElement("div");
  questionDiv.classList.add("question");

  const flagAndQuestion = document.createElement("div");
  flagAndQuestion.classList.add("flag-and-question");

  const flagButton = document.createElement("button");
  flagButton.classList.add("flag-button");
  flagButton.setAttribute("data-question", q.question);
  const isMarked = markedQuestions.some(markedQ => markedQ.question === q.question);
  flagButton.classList.toggle("red", isMarked);
  flagButton.textContent = "⚑";
  flagButton.onclick = () => markQuestion(q);
  flagAndQuestion.appendChild(flagButton);

  const questionText = document.createElement("p");
  questionText.innerHTML = q.question.replace(/\n\n/g, '<br><br>').replace(/\n/g, '<br>');
  flagAndQuestion.appendChild(questionText);
  questionDiv.appendChild(flagAndQuestion);

  const answersDiv = document.createElement("div");
  answersDiv.classList.add("answers");
  q.answers.forEach((ans, ansIndex) => {
    const answerButton = document.createElement("button");
    answerButton.textContent = ans;
    answerButton.classList.add("answer-button");
    answerButton.onclick = () => selectAnswer(currentQuestion, ansIndex, answerButton);
    answersDiv.appendChild(answerButton);
  });
  questionDiv.appendChild(answersDiv);

  if (mode === 'exercise' || mode === 'flagged') {
    const counter = document.createElement("p");
    counter.className = "q-counter";
    counter.textContent = "Question " + (currentQuestion + 1) + " / " + numQuestions + (q.correct.length > 1 ? " · plusieurs réponses possibles" : "");
    questionDiv.prepend(counter);
    const submitButton = document.createElement("button");
    submitButton.textContent = "Soumettre";
    submitButton.className = "primary";

    const nextButton = document.createElement("button");
    nextButton.textContent = "Suivant";
    nextButton.className = "primary";
    nextButton.style.display = "none";
    nextButton.onclick = nextQuestion;

    const endButton = document.createElement("button");
    endButton.textContent = "Terminer";
    endButton.onclick = resetQuiz;

    submitButton.onclick = function() {
      checkAnswer(currentQuestion);
      submitButton.style.display = "none";
      nextButton.style.display = "inline-block";
    };

    questionDiv.appendChild(submitButton);
    questionDiv.appendChild(nextButton);
    questionDiv.appendChild(endButton);
  }
  questionsDiv.appendChild(questionDiv);
}

function selectAnswer(questionIndex, answerIndex, button) {
  const q = shuffledQuiz[questionIndex];
  button.classList.toggle("selected");
}

function nextQuestion() {
  currentQuestion++;
  showQuestion();
}

function showExplanation(questionDiv, q) {
  if (!q.explanation || questionDiv.querySelector(".explanation")) return;
  const explanationElem = document.createElement("p");
  explanationElem.className = "explanation";
  explanationElem.textContent = q.explanation;
  questionDiv.appendChild(explanationElem);
}

function checkAnswer(questionIndex) {
  const q = shuffledQuiz[questionIndex];
  const questionDiv = document.querySelector("#questions .question:nth-child(1)");
  if (questionDiv.dataset.answered) return;
  questionDiv.dataset.answered = "true";
  const buttons = questionDiv.querySelectorAll(".answer-button");
  buttons.forEach(function(button) { button.disabled = true; });
  let candidateSelected = [];
  buttons.forEach((button, index) => {
    if (button.classList.contains("selected")) {
      candidateSelected.push(index);
    }
  });
  buttons.forEach((button, index) => {
    if (q.correct.includes(index)) {
      button.classList.add("correct");
      if (button.classList.contains("selected")) {
        if (!button.querySelector(".check-mark")) {
          button.insertAdjacentHTML("afterbegin", "<span class='check-mark'>✓ </span>");
        }
        button.classList.remove("selected");
      }
    } else if (button.classList.contains("selected")) {
      button.classList.add("incorrect");
      button.classList.remove("selected");
    }
  });
  const missingCorrect = q.correct.filter(correctIndex => !candidateSelected.includes(correctIndex));
  if (q.correct.length > 1 && missingCorrect.length > 0) {
    const messageElem = document.createElement("p");
    messageElem.className = "missing-message";
    messageElem.textContent = "Attention il y a plusieurs bonnes réponses";
    questionDiv.appendChild(messageElem);
  }
  showExplanation(questionDiv, q);
  const correctSelected = candidateSelected.filter(ans => q.correct.includes(ans)).length;
  const incorrectSelected = candidateSelected.length - correctSelected;
  const isCorrect = correctSelected === q.correct.length && incorrectSelected === 0;
  if (isCorrect) score++;
  recordQuestionResult(q, isCorrect);
  renderExerciseProgress();
  document.getElementById("score").textContent = `Score: ${score}/${numQuestions}`;
}

function endExam() {
  if (examSubmitted) return;
  examSubmitted = true;
  const questionsDiv = document.getElementById("questions");
  const questionDivs = questionsDiv.querySelectorAll(".question");
  
  // Réinitialiser le score avant de recalculer
  score = 0;
  
  questionDivs.forEach((questionDiv, index) => {
    const q = shuffledQuiz[index]; // CORRECTION: utiliser shuffledQuiz au lieu de quiz
    const buttons = questionDiv.querySelectorAll(".answer-button");
    let candidateSelected = [];
    buttons.forEach((button, btnIndex) => {
      if (button.classList.contains("selected")) {
        candidateSelected.push(btnIndex);
      }
    });
    
    buttons.forEach((button, btnIndex) => {
      if (q.correct.includes(btnIndex)) {
        button.classList.add("correct");
        if (button.classList.contains("selected")) {
          if (!button.querySelector(".check-mark")) {
            button.insertAdjacentHTML("afterbegin", "<span class='check-mark'>✓ </span>");
          }
          button.classList.remove("selected");
        }
      } else if (button.classList.contains("selected")) {
        button.classList.add("incorrect");
        button.classList.remove("selected");
      }
    });
    
    const missingCorrect = q.correct.filter(idx => !candidateSelected.includes(idx));
    if (q.correct.length > 1 && missingCorrect.length > 0) {
      const messageElem = document.createElement("p");
      messageElem.className = "missing-message";
      messageElem.textContent = "Attention il y a plusieurs bonnes réponses";
      questionDiv.appendChild(messageElem);
    }
    showExplanation(questionDiv, q);

    // Calculer le score
    const correctSelected = candidateSelected.filter(ans => q.correct.includes(ans)).length;
    const incorrectSelected = candidateSelected.length - correctSelected;
    const isCorrect = (correctSelected === q.correct.length && incorrectSelected === 0);
    
    questionDiv.dataset.examCorrect = String(isCorrect);
    if (isCorrect) {
      score++;
    } else {
      // CORRECTION: Ajouter aux questions marquées SEULEMENT si la réponse est incorrecte
      if (mode === 'exam' && !markedQuestions.some(markedQ => markedQ.question === q.question)) {
        markedQuestions.push(q);
      }
    }
  });
  localStorage.setItem('markedQuestions', JSON.stringify(markedQuestions));
  clearExamTimer();
  var points = 0;
  questionDivs.forEach(function(div,index) {
    if (div.dataset.examCorrect === "true") points += shuffledQuiz[index].examPoints;
    div.querySelectorAll(".answer-button").forEach(function(button) { button.disabled = true; });
  });
  var percentage = Math.max(0,Math.min(100,points));
  var grade = examGrade(percentage);
  var result = {theme:examThemeIndex+1, percentage:percentage, grade:grade};
  examThemeResults.push(result);
  document.getElementById("feedback").textContent = grade >= 4 ? "Thème réussi" : "Thème non réussi";
  document.getElementById("feedback").className = "feedback-text " + (grade>=4 ? "green":"red");
  document.getElementById("score").textContent = "Résultat pondéré : " + percentage.toFixed(1) + "% · Note : " + grade + "/6";
  document.getElementById("endButton").classList.add("hidden");
  var next = document.createElement("button"); next.id = "backButton";
  if (examThemeIndex < REAL_EXAM.length-1) {
    next.textContent = "Commencer le thème suivant";
    next.onclick = function() { examThemeIndex++; startExamTheme(); };
  } else {
    var passed = examThemeResults.every(function(r) { return r.grade>=4; });
    document.getElementById("feedback").textContent = passed ? "Examen blanc réussi : chaque thème atteint 4/6." : "Examen blanc non réussi : au moins un thème est inférieur à 4/6.";
    var recap = document.createElement("ul");
    examThemeResults.forEach(function(r) {
      var line = document.createElement("li");
      line.textContent = "Thème " + r.theme + " : " + r.grade + "/6 (" + r.percentage.toFixed(1) + "%)";
      recap.appendChild(line);
    });
    document.getElementById("questions").appendChild(recap);
    examHistory.push({date:new Date().toISOString(),themes:examThemeResults.slice(),passed:passed});
    localStorage.setItem("examHistory",JSON.stringify(examHistory));
    setSession(false);
    next.textContent = "Retour à l'accueil"; next.onclick = resetQuiz;
  }
  document.getElementById("game").appendChild(next);
}

function showFinalScore() {
  const percentage = (score / numQuestions) * 100;
  alert(`Vous avez terminé l'exercice avec un score de ${percentage.toFixed(2)}%`);
  
  // Sauvegarder le résultat pour la plage de questions
  if (mode === 'exercise' && currentRangeKey) {
    exerciseResults[currentRangeKey] = percentage.toFixed(2);
    localStorage.setItem('exerciseResults', JSON.stringify(exerciseResults));
  }
  
  goBackToHome();
}

function resetQuiz() {
  clearExamTimer();
  setSession(false);
  setNav("home");
  renderHome();
  currentQuestion = 0;
  score = 0;
  mode = '';
  numQuestions = 50;
  shuffledQuiz = [];
  currentRangeKey = '';
  document.getElementById("game").classList.add("hidden");
  document.querySelector(".quiz-container").classList.remove("hidden");
  document.getElementById("footer").style.display = "block";
  document.getElementById("score").classList.add("hidden");
  document.getElementById("feedback").classList.add("hidden");
  const backButton = document.getElementById("game").querySelector("button#backButton");
  if (backButton) {
    backButton.remove();
  }
}

function showHistory() {
  window.scrollTo(0,0);
  hideAll();
  setNav("history");
  document.getElementById("historyPage").classList.remove("hidden");
  displayHistory();
}

function displayHistory() {
  const historyContent = document.getElementById("historyContent");
  historyContent.innerHTML = "";
  if (examHistory.length === 0) {
    historyContent.textContent = "Aucun examen effectué.";
    return;
  }
  const historyList = document.createElement("ul");
  examHistory.forEach((score, index) => {
    const listItem = document.createElement("li");
    listItem.textContent = typeof score === "number" ? `Ancien examen ${index + 1}: ${score.toFixed(2)}%` : "Examen " + (index+1) + " : " + (score.passed ? "réussi" : "non réussi") + " · " + score.themes.map(function(r) { return "T" + r.theme + " : " + r.grade + "/6"; }).join(" · ");
    historyList.appendChild(listItem);
  });
  historyContent.appendChild(historyList);
}

function goBackToHome() {
  if (mode === "exam" && !examSubmitted && !document.getElementById("game").classList.contains("hidden")) {
    if (!confirm("Un examen est en cours. Le quitter sans le soumettre ?")) return;
    mode = "";
  }
  clearExamTimer();
  window.scrollTo(0,0);
  setSession(false);
  setNav("home");
  renderHome();
  var ids = ["game","examIntroPage","exerciseRangePage","syllabusPage","historyPage","flashcardsPage","flashcardDeckPage","schemasPage","schemasCategoryPage","schemaDetailPage"];
  ids.forEach(function(id) { document.getElementById(id).classList.add("hidden"); });
  document.querySelector(".quiz-container").classList.remove("hidden");
  document.getElementById("footer").style.display = "block";
}

function hideAll() {
  var ids = ["game","examIntroPage","exerciseRangePage","syllabusPage","historyPage","flashcardsPage","flashcardDeckPage","schemasPage","schemasCategoryPage","schemaDetailPage"];
  ids.forEach(function(id) { document.getElementById(id).classList.add("hidden"); });
  document.querySelector(".quiz-container").classList.add("hidden");
  document.getElementById("footer").style.display = "none";
}

function resetCache() {
  localStorage.removeItem('examHistory');
  localStorage.removeItem("previousExamQuestions");
  localStorage.removeItem('markedQuestions');
  localStorage.removeItem('exerciseResults');
  localStorage.removeItem('questionResultsV1');
  questionResults = {};
  localStorage.removeItem('markedFlashcards');
  localStorage.removeItem('markedSchemas');
  examHistory = [];
  markedQuestions = [];
  exerciseResults = {};
  if (typeof markedFlashcards !== 'undefined') markedFlashcards = [];
  if (typeof markedSchemas !== 'undefined') markedSchemas = [];
  alert("Le cache a été réinitialisé.");
  displayHistory();
  if (!document.getElementById("exerciseRangePage").classList.contains("hidden")) {
    chooseExerciseRange();
  }
}// --- SCHEMAS ---

var schemasData = null;
var schemasLoaded = false;
var currentSchemaCategory = "";
var markedSchemas = JSON.parse(localStorage.getItem("markedSchemas")) || [];

var schemaCategories = [
  "Physiologie et Chimie","La Cellule","Les Tissus",
  "Système Cardio-vasculaire","Système Lymphatique","Système Respiratoire",
  "Système Nerveux","Système Endocrinien","Système Digestif",
  "Système Urinaire","Système Reproducteur","Système Locomoteur",
  "Les Sens","Traumatologie","Questionnaire d'entraînement"
];

function isSchemaMarked(name) { return markedSchemas.indexOf(name) !== -1; }

function toggleSchemaMarked(name) {
  var idx = markedSchemas.indexOf(name);
  if (idx === -1) { markedSchemas.push(name); } else { markedSchemas.splice(idx, 1); }
  localStorage.setItem("markedSchemas", JSON.stringify(markedSchemas));
}

function showSchemas() {
  window.scrollTo(0,0);
  hideAll();
  document.getElementById("schemasPage").classList.remove("hidden");
  if (!schemasLoaded) {
    fetch("schemas.json")
      .then(function(r) { return r.json(); })
      .then(function(data) { schemasData = data; schemasLoaded = true; renderSchemasFolders(); })
      .catch(function(e) { console.error("Erreur schemas.json:", e); schemasData = []; renderSchemasFolders(); });
  } else { renderSchemasFolders(); }
}

function renderSchemasFolders() {
  var container = document.getElementById("schemasFolders");
  container.innerHTML = "";
  schemaCategories.forEach(function(cat) {
    var schemas = schemasData ? schemasData.filter(function(s) { return s.category === cat; }) : [];
    var count = schemas.length;
    var btn = document.createElement("button");
    btn.className = "fc-folder-btn";
    btn.textContent = "📁 " + cat + (count > 0 ? " (" + count + ")" : "");
    btn.setAttribute("data-cat", cat);
    btn.addEventListener("click", function() { openSchemaCategory(this.getAttribute("data-cat")); });
    container.appendChild(btn);
  });
}

function openSchemaCategory(cat) {
  window.scrollTo(0,0);
  currentSchemaCategory = cat;
  document.getElementById("schemasPage").classList.add("hidden");
  document.getElementById("schemasCategoryPage").classList.remove("hidden");
  document.getElementById("schemasCategoryTitle").textContent = cat;
  renderSchemasGrid();
}

function backToSchemasCategories() {
  window.scrollTo(0,0);
  document.getElementById("schemasCategoryPage").classList.add("hidden");
  document.getElementById("schemasPage").classList.remove("hidden");
  renderSchemasFolders();
}

function renderSchemasGrid() {
  var grid = document.getElementById("schemasGrid");
  grid.innerHTML = "";
  var schemas = schemasData ? schemasData.filter(function(s) { return s.category === currentSchemaCategory; }) : [];
  if (schemas.length === 0) {
    grid.innerHTML = "<p class='missing-message'>Aucun schéma disponible pour cette catégorie pour le moment.</p>";
    return;
  }
  schemas.forEach(function(schema) {
    var globalIndex = schemasData.indexOf(schema);
    var card = document.createElement("div");
    card.className = "schema-card";
    card.setAttribute("data-index", globalIndex);
    var img = document.createElement("img");
    img.src = schema.image;
    img.alt = schema.name;
    img.className = "schema-thumb";
    var labelRow = document.createElement("div");
    labelRow.className = "schema-label-row";
    var cardFlag = document.createElement("button");
    cardFlag.className = "flag-button schema-card-flag" + (isSchemaMarked(schema.name) ? " red" : "");
    cardFlag.textContent = "⚑";
    cardFlag.title = "Marquer";
    cardFlag.addEventListener("click", function(e) {
      e.stopPropagation();
      toggleSchemaMarked(schema.name);
      this.className = "flag-button schema-card-flag" + (isSchemaMarked(schema.name) ? " red" : "");
    });
    var label = document.createElement("span");
    label.className = "schema-label";
    label.textContent = schema.name;
    labelRow.appendChild(cardFlag);
    labelRow.appendChild(label);
    card.appendChild(img);
    card.appendChild(labelRow);
    card.addEventListener("click", function() { openSchema(parseInt(this.getAttribute("data-index"))); });
    grid.appendChild(card);
  });
}

function backToSchemasGrid() {
  window.scrollTo(0,0);
  document.getElementById("schemaDetailPage").classList.add("hidden");
  document.getElementById("schemasCategoryPage").classList.remove("hidden");
  renderSchemasGrid();
}

function openSchema(index) {
  var schema = schemasData[index];
  document.getElementById("schemasCategoryPage").classList.add("hidden");
  document.getElementById("schemaDetailPage").classList.remove("hidden");
  var content = document.getElementById("schemaDetailContent");
  var allAnswers = schema.elements.map(function(e) { return e.answer; });
  var uniqueAnswers = allAnswers.filter(function(v, i, a) { return a.indexOf(v) === i; });
  uniqueAnswers.sort();
  window.scrollTo(0, 0);
  var marked = isSchemaMarked(schema.name);
  var safeName = schema.name.replace(/"/g, "&quot;");
  var html = "<div class='schema-title-row'>";
  html += "<button class='flag-button schema-detail-flag" + (marked ? " red" : "") + "' ";
  html += "onclick='toggleSchemaMarked(\"" + safeName + "\");";
  html += "this.className=\"flag-button schema-detail-flag\"+(isSchemaMarked(\"" + safeName + "\")?\" red\":\"\");'>⚑</button>";
  html += "<h2 style='display:inline;margin-left:8px'>" + schema.name + "</h2></div>";
  html += "<img src='" + schema.image + "' class='schema-full-img' alt='" + schema.name + "'>";
  html += "<div class='schema-elements'>";
  html += "<p class='schema-instructions'>Associez chaque numéro au bon élément :</p>";
  schema.elements.forEach(function(el) {
    html += "<div class='schema-row'>";
    html += "<span class='schema-number'>" + el.number + "</span>";
    html += "<select class='schema-select' data-answer='" + el.answer.replace(/'/g,"&#39;") + "'>";
    html += "<option value=''>— Choisir —</option>";
    uniqueAnswers.forEach(function(ans) {
      html += "<option value='" + ans.replace(/'/g,"&#39;") + "'>" + ans + "</option>";
    });
    html += "</select><span class='schema-result'></span></div>";
  });
  html += "</div>";
  html += "<button onclick='checkSchema()' style='margin-top:15px'>✔ Vérifier</button>";
  html += "<button onclick='resetSchema()' style='margin-top:15px'>↺ Recommencer</button>";
  html += "<p id='schemaScore' class='schema-score'></p>";
  content.innerHTML = html;
}

function checkSchema() {
  var rows = document.querySelectorAll(".schema-row");
  var correct = 0;
  var total = rows.length;
  rows.forEach(function(row) {
    var select = row.querySelector(".schema-select");
    var result = row.querySelector(".schema-result");
    var expected = select.getAttribute("data-answer");
    var chosen = select.value;
    if (chosen === "") {
      result.textContent = " \u2717 \u2192 " + expected;
      result.className = "schema-result schema-incorrect";
      select.style.borderColor = "red";
    } else if (chosen === expected) {
      result.textContent = " ✓"; result.className = "schema-result schema-correct";
      select.style.borderColor = "green"; correct++;
    } else {
      result.textContent = " ✗ → " + expected;
      result.className = "schema-result schema-incorrect";
      select.style.borderColor = "red";
    }
  });
  var pct = Math.round((correct / total) * 100);
  var scoreEl = document.getElementById("schemaScore");
  scoreEl.textContent = "Score : " + correct + " / " + total + " (" + pct + "%)";
  scoreEl.className = "schema-score " + (pct >= 80 ? "schema-score-good" : "schema-score-bad");
}

function resetSchema() {
  document.querySelectorAll(".schema-select").forEach(function(s) { s.value = ""; s.style.borderColor = ""; });
  document.querySelectorAll(".schema-result").forEach(function(r) { r.textContent = ""; r.className = "schema-result"; });
  document.getElementById("schemaScore").textContent = "";
}

// --- FLASHCARDS ---

var flashcardsData = null;
var markedFlashcards = JSON.parse(localStorage.getItem('markedFlashcards')) || [];
var currentDeckCards = [];
var currentCardIndex = 0;

var flashcardDecks = [
  "Physiologie et Chimie","La Cellule","Les Tissus",
  "Système Cardio-vasculaire","Système Lymphatique","Système Respiratoire",
  "Système Nerveux","Système Endocrinien","Système Digestif",
  "Système Urinaire","Système Reproducteur","Système Locomoteur",
  "Les Sens","Traumatologie","Questionnaire d'entraînement"
];

function showFlashcards() {
  window.scrollTo(0,0);
  hideAll();
  document.getElementById("flashcardsPage").classList.remove("hidden");
  if (flashcardsData === null) {
    fetch("flashcards.json")
      .then(function(r) { return r.json(); })
      .then(function(data) { flashcardsData = data; renderFlashcardFolders(); })
      .catch(function() { flashcardsData = {}; renderFlashcardFolders(); });
  } else { renderFlashcardFolders(); }
}

function renderFlashcardFolders() {
  var container = document.getElementById("flashcardsFolders");
  container.innerHTML = "";
  var markedCount = markedFlashcards.length;
  var markedBtn = document.createElement("button");
  markedBtn.className = "exercise-marked-btn";
  var flagSpan = document.createElement("span");
  flagSpan.textContent = "⚑";
  flagSpan.style.marginRight = "6px";
  flagSpan.style.color = markedCount > 0 ? "red" : "#555";
  markedBtn.appendChild(flagSpan);
  markedBtn.appendChild(document.createTextNode("Flashcards Marquées"));
  if (markedCount > 0) {
    var countSpan = document.createElement("span");
    countSpan.className = "marked-count";
    countSpan.textContent = " (" + markedCount + ")";
    markedBtn.appendChild(countSpan);
  }
  markedBtn.onclick = function() { openMarkedFlashcards(); };
  container.appendChild(markedBtn);
  var sep = document.createElement("p");
  sep.className = "exercise-section-label";
  sep.textContent = "Choisissez un dossier :";
  container.appendChild(sep);
  for (var i = 0; i < flashcardDecks.length; i++) {
    var deckName = flashcardDecks[i];
    var cards = flashcardsData[deckName];
    var count = (cards && cards.length) ? cards.length : 0;
    var btn = document.createElement("button");
    btn.className = "fc-folder-btn";
    btn.textContent = "📁 " + deckName + (count > 0 ? " (" + count + ")" : "");
    btn.setAttribute("data-deck", deckName);
    btn.addEventListener("click", function() { openFlashcardDeck(this.getAttribute("data-deck")); });
    container.appendChild(btn);
  }
}

function openMarkedFlashcards() {
  window.scrollTo(0,0);
  document.getElementById("flashcardsPage").classList.add("hidden");
  document.getElementById("flashcardDeckPage").classList.remove("hidden");
  currentDeckCards = markedFlashcards;
  currentCardIndex = 0;
  var content = document.getElementById("flashcardDeckContent");
  if (markedFlashcards.length === 0) {
    content.innerHTML = "<h2>Flashcards Marquées</h2><p class='missing-message'>Aucune flashcard marquée pour le moment.</p>";
    return;
  }
  renderDeckPage("Flashcards Marquées");
}

function backToFlashcards() {
  window.scrollTo(0,0);
  document.getElementById("flashcardDeckPage").classList.add("hidden");
  document.getElementById("flashcardsPage").classList.remove("hidden");
  renderFlashcardFolders();
}

function openFlashcardDeck(deckName) {
  window.scrollTo(0,0);
  document.getElementById("flashcardsPage").classList.add("hidden");
  document.getElementById("flashcardDeckPage").classList.remove("hidden");
  var cards = (flashcardsData && flashcardsData[deckName]) ? flashcardsData[deckName] : [];
  currentDeckCards = cards;
  currentCardIndex = 0;
  var content = document.getElementById("flashcardDeckContent");
  if (cards.length === 0) {
    content.innerHTML = "<h2>" + deckName + "</h2><p class='missing-message'>Aucune flashcard disponible pour ce dossier pour le moment.</p>";
    return;
  }
  renderDeckPage(deckName);
}

function renderDeckPage(title) {
  var content = document.getElementById("flashcardDeckContent");
  content.innerHTML =
    "<h2>" + title + "</h2>" +
    "<div class='fc-mode-btns'>" +
      "<button class='fc-mode-btn active' id='btnSequential' onclick='switchDeckMode(\"sequential\")'>\u25b6 S\u00e9quentiel</button>" +
      "<button class='fc-mode-btn' id='btnSummary' onclick='switchDeckMode(\"summary\")'>\u2261 R\u00e9sum\u00e9</button>" +
    "</div>" +
    "<div id='flashcardArea'></div>" +
    "<div id='flashcardNav'></div>";
  renderCard();
}

function switchDeckMode(mode) {
  document.getElementById("btnSequential").className = "fc-mode-btn" + (mode === "sequential" ? " active" : "");
  document.getElementById("btnSummary").className = "fc-mode-btn" + (mode === "summary" ? " active" : "");
  if (mode === "sequential") {
    document.getElementById("flashcardNav").style.display = "";
    renderCard();
  } else {
    renderFlashcardSummary();
  }
}

function renderFlashcardSummary() {
  window.scrollTo(0,0);
  var area = document.getElementById("flashcardArea");
  var nav = document.getElementById("flashcardNav");
  nav.style.display = "none";
  area.innerHTML = "";
  var list = document.createElement("div");
  list.className = "fc-summary-list";
  currentDeckCards.forEach(function(card, idx) {
    var item = document.createElement("div");
    item.className = "fc-summary-item" + (isFlashcardMarked(card) ? " fc-summary-marked" : "");
    item.setAttribute("data-idx", idx);

    var num = document.createElement("span");
    num.className = "fc-summary-num";
    num.textContent = (idx + 1) + ".";

    var link = document.createElement("span");
    link.className = "fc-summary-link";
    link.textContent = card.front;

    item.appendChild(num);
    item.appendChild(link);
    item.addEventListener("click", function() {
      openCardFromSummary(parseInt(this.getAttribute("data-idx")));
    });
    list.appendChild(item);
  });
  area.appendChild(list);
}

function openCardFromSummary(idx) {
  window.scrollTo(0,0);
  currentCardIndex = idx;
  document.getElementById("btnSequential").className = "fc-mode-btn active";
  document.getElementById("btnSummary").className = "fc-mode-btn";
  document.getElementById("flashcardNav").style.display = "";
  renderCard();
}

function markFlashcard(card) {
  var idx = markedFlashcards.findIndex(function(c) { return c.front === card.front; });
  if (idx === -1) { markedFlashcards.push(card); } else { markedFlashcards.splice(idx, 1); }
  localStorage.setItem('markedFlashcards', JSON.stringify(markedFlashcards));
}

function isFlashcardMarked(card) {
  return markedFlashcards.some(function(c) { return c.front === card.front; });
}

function renderCard() {
  var area = document.getElementById("flashcardArea");
  var nav  = document.getElementById("flashcardNav");
  var card = currentDeckCards[currentCardIndex];
  var cardDiv = document.createElement("div");
  cardDiv.className = "fc-card";
  cardDiv.id = "fcCard";
  var front = document.createElement("div");
  front.className = "fc-front";
  front.innerHTML = card.front.replace(/\n/g, '<br>');
  var back = document.createElement("div");
  back.className = "fc-back hidden";
  back.innerHTML = card.back.replace(/\n/g, '<br>');
  cardDiv.appendChild(front);
  cardDiv.appendChild(back);
  cardDiv.addEventListener("click", function() { flipCard(); });
  var counter = document.createElement("p");
  counter.className = "fc-counter";
  counter.textContent = (currentCardIndex + 1) + " / " + currentDeckCards.length;
  var flagBtn = document.createElement("button");
  flagBtn.className = "flag-button" + (isFlashcardMarked(card) ? " red" : "");
  flagBtn.textContent = "⚑";
  flagBtn.title = "Marquer cette carte";
  flagBtn.addEventListener("click", function(e) {
    e.stopPropagation();
    markFlashcard(card);
    flagBtn.className = "flag-button" + (isFlashcardMarked(card) ? " red" : "");
  });
  var topRow = document.createElement("div");
  topRow.className = "fc-top-row";
  topRow.appendChild(counter);
  topRow.appendChild(flagBtn);
  var hint = document.createElement("p");
  hint.className = "fc-hint";
  hint.textContent = "Cliquez sur la carte pour retourner";
  area.innerHTML = "";
  area.appendChild(topRow);
  area.appendChild(cardDiv);
  area.appendChild(hint);
  nav.innerHTML = "";
  if (currentCardIndex > 0) {
    var prevBtn = document.createElement("button");
    prevBtn.textContent = "◀ Précédent";
    prevBtn.onclick = function() { currentCardIndex--; renderCard(); };
    nav.appendChild(prevBtn);
  }
  if (currentCardIndex < currentDeckCards.length - 1) {
    var nextBtn = document.createElement("button");
    nextBtn.textContent = "Suivant ▶";
    nextBtn.onclick = function() { currentCardIndex++; renderCard(); };
    nav.appendChild(nextBtn);
  }
}

function flipCard() {
  var front = document.querySelector("#fcCard .fc-front");
  var back  = document.querySelector("#fcCard .fc-back");
  if (!front || !back) return;
  if (back.classList.contains("hidden")) {
    front.classList.add("hidden");
    back.classList.remove("hidden");
  } else {
    back.classList.add("hidden");
    front.classList.remove("hidden");
  }
}

const accountingLessons = {
  "15.1": [
    "D’où vient l’argent du restaurant ?",
    "À Genève, Léa ouvre le Café des Ormes. Elle apporte 60 000 CHF et emprunte 20 000 CHF. Sa banque affiche 80 000 CHF. A-t-elle déjà gagné de l’argent ? Aucun client n’a encore payé de repas. Les 80 000 CHF sont des financements.\n#Lire un bilan dans les deux sens\nL’actif montre ce que l’entreprise possède ou peut réclamer. Le passif indique qui finance ces ressources. Une dette devra être remboursée. Les fonds propres représentent ce qui resterait aux propriétaires après déduction des dettes, aux valeurs comptables.\nLéa paie un four 20 000 et constitue un stock de départ de 5 000. On isole la TVA jusqu’au module 16. Les montants des quatre premières leçons sont hors taxe.\n|Actif|CHF|Passif|CHF\n|Banque|55 000|Emprunt|20 000\n|Stock|5 000|Apport|60 000\n|Four|20 000|—|—\n|Total|80 000|Total|80 000\n!Actif − dettes = fonds propres. Ici, 80 000 − 20 000 = 60 000 CHF.\n#Pourquoi garder des liquidités ?\nLa banque et les stocks font partie de l’actif circulant. Le four sert plusieurs années, c’est une immobilisation. Léa peut payer son fournisseur avec son solde bancaire. Elle devrait vendre le four pour transformer sa valeur en argent, au risque de devoir arrêter la cuisine.\n#Décider avant de s’endetter\nLa banque regarde la capacité de remboursement, le fournisseur le délai de paiement et Léa la marge par repas. Pour comparer deux offres, sépare le coût du crédit de son remboursement. Sur une échéance de 1 100 dont 100 d’intérêts, la dette baisse de 1 000 et la charge financière vaut 100. Cet exemple est indépendant du bilan ci-dessus.",
    [
      [
        "Après l’achat du four et du stock, combien reste-t-il en banque, hors TVA ?",
        55000,
        "Additionne les financements puis retire les deux paiements. 60 000 + 20 000 − 20 000 − 5 000 = 55 000."
      ],
      [
        "Un autre café possède 93 000 d’actifs et doit 28 000. Quels sont ses fonds propres ?",
        65000,
        "93 000 − 28 000 = 65 000. Les dettes appartiennent aux créanciers."
      ],
      [
        "Sur une échéance de 2 300 dont 180 d’intérêts, de combien baisse la dette ?",
        2120,
        "2 300 − 180 = 2 120 de capital remboursé. Les 180 diminuent le résultat."
      ]
    ]
  ],
  "15.2": [
    "Passer une écriture sans deviner le sens",
    "Le journal raconte les opérations dans l’ordre des dates. Le grand livre les regroupe par compte. Le bilan décrit une date, le compte de résultat une période. Une facture et son règlement sont deux événements distincts.\n#1 · Choisir les comptes\nPars de la pièce justificative. Qu’est-ce qui entre ou sort ? Quelle dette apparaît ou disparaît ? Classe chaque compte puis repère le sens de sa variation.\n|Famille|Débit · gauche|Crédit · droite\n|Actif · banque|Augmente|Diminue\n|Dettes et fonds propres|Diminuent|Augmentent\n|Charge · loyer|Augmente|Diminue\n|Produit · ventes|Diminue|Augmente\n!Débit et crédit indiquent les côtés du compte. Le total débité doit égaler le total crédité pour chaque écriture.\n#2 · Journal d’ouverture du Café des Ormes\n|Opération|Débit|Crédit|CHF\n|Apport|Banque|Capital|60 000\n|Prêt reçu|Banque|Emprunt|20 000\n|Four payé|Matériel|Banque|20 000\n|Stock initial|Stock|Banque|5 000\n#3 · Reporter dans les comptes en T\n@Banque\n|Débit|Crédit\n|Apport 60 000|Four 20 000\n|Prêt 20 000|Stock 5 000\nLe débit dépasse le crédit de 55 000. C’est le solde débiteur de la banque. Retrouve-le dans le bilan du module 15.1.\n@Matériel\n|Débit|Crédit\n|Four 20 000|—\n#4 · Distinguer une charge de son paiement\nExemple indépendant. Le 8 mai, la blanchisserie facture 600 à payer plus tard. Le service a déjà été rendu. Le 30 mai, Léa paie la facture.\n|Date|Débit|Crédit|CHF\n|8 mai|Blanchisserie|Fournisseurs|600\n|30 mai|Fournisseurs|Banque|600\nLa dette augmente au crédit puis disparaît au débit. Enregistrer une deuxième charge le 30 mai réduirait le bénéfice de 600 à tort.\n#5 · Lire le résultat\nUne vente à crédit augmente les créances clients et les produits. L’encaissement déplace ensuite la créance vers la banque. Pour mesurer la performance, retire les charges des produits de la période. Le module 16.2 reconstitue le résultat annuel du café.",
    [
      [
        "Une facture de linge de 600 a déjà été enregistrée. Quelle charge supplémentaire lors du paiement ?",
        0,
        "Débit Fournisseurs, crédit Banque. La charge a été constatée à réception de la facture."
      ],
      [
        "Banque au débit 12 000. Le café règle 3 400 puis encaisse 900. Nouveau solde ?",
        9500,
        "12 000 − 3 400 + 900 = 9 500. Un actif augmente au débit."
      ],
      [
        "Ventes 18 000 dont 2 000 encore à encaisser, charges 13 500. Quel bénéfice en comptabilité d’engagement ?",
        4500,
        "18 000 − 13 500 = 4 500. Les 2 000 restent au bilan dans les créances."
      ]
    ]
  ],
  "15.3": [
    "Des achats à la marge brute",
    "Léa achète des denrées pour 35 000 pendant l’année. Une partie reste en réserve au 31 décembre. Pour savoir ce que les ventes ont réellement consommé, il faut compter ce qui reste et tenir compte du stock disponible au début.\n#Inventorier la réserve\nCompte les unités, vérifie les conditionnements et valorise chaque ligne. Dans cet exemple simplifié, les produits sont utilisables et valorisés au coût d’acquisition. Un carton de 12 bouteilles à 3 CHF l’unité vaut 36 CHF. Ne prends pas le prix de la carte.\n|Inventaire au 31 décembre|Calcul|CHF\n|Épicerie|100 × 15|1 500\n|Boissons|400 × 5|2 000\n|Produits frais|50 × 10|500\n|Stock final|Somme|4 000\n!Consommation = stock initial + achats nets − stock final. Ici, 5 000 + 35 000 − 4 000 = 36 000 CHF.\n#Corriger les achats à la clôture\nAvec un inventaire intermittent, les achats de l’année ont été comptés en charges. Le café termine avec 1 000 de moins en réserve. Il faut donc ajouter 1 000 de consommation et diminuer l’actif Stock.\n|Situation|Débit|Crédit\n|Baisse de 1 000|Variation de stock|Stock\n|Hausse de 1 000|Stock|Variation de stock\nLa seconde ligne montre le cas inverse. Elle réduit le coût consommé. N’enregistre qu’une seule des deux lignes selon l’inventaire réel.\n#Que reste-t-il pour couvrir les autres charges ?\nSur 120 000 de ventes nettes, la marge brute est de 84 000. Le coût des marchandises représente 36 000 ÷ 120 000 = 30 % des ventes. La marge brute représente donc 70 %. Il reste encore le personnel, le loyer et l’usure du matériel à financer.\nUn écart entre consommation réelle et recettes théoriques peut venir de pertes, de portions différentes ou d’une erreur de comptage. Vérifie les unités avant de conclure.",
    [
      [
        "Stock initial 8 000, achats nets 31 000, stock final 9 500. Coût consommé ?",
        29500,
        "8 000 + 31 000 − 9 500 = 29 500. La hausse de stock réduit la consommation."
      ],
      [
        "Pour 85 000 de ventes et 25 500 consommés, quelle marge brute en CHF ?",
        59500,
        "85 000 − 25 500 = 59 500. Il reste à déduire les autres charges."
      ],
      [
        "Le stock final est surévalué de 700. De combien le bénéfice est-il surestimé ?",
        700,
        "Soustraire 700 de trop réduit artificiellement la charge de 700. Le bénéfice augmente du même montant."
      ]
    ]
  ],
  "15.4": [
    "Combien coûte une année d’utilisation du four ?",
    "Le four de 20 000 CHF est payé dès l’ouverture. Il servira pendant cinq exercices complets. Léa estime sa valeur résiduelle à zéro. L’achat échange un actif bancaire contre du matériel. L’amortissement répartit ensuite le coût sur les années d’utilisation.\n#Deux modèles sur cinq ans\nEn linéaire, divise la valeur à amortir par la durée. En dégressif, applique un taux à la valeur restante au début de chaque année. Pour comparer, on prend ici 40 % et on solde le reliquat la dernière année. Ce taux est une hypothèse pédagogique, sans portée fiscale.\n|Année|Charge linéaire|Solde linéaire|Charge dégressive|Solde dégressif\n|1|4 000|16 000|8 000|12 000\n|2|4 000|12 000|4 800|7 200\n|3|4 000|8 000|2 880|4 320\n|4|4 000|4 000|1 728|2 592\n|5|4 000|0|2 592|0\nPour la deuxième année dégressive, pars de 12 000 et multiplie par 40 %. La charge vaut 4 800. La valeur de clôture vaut 12 000 − 4 800 = 7 200. La dernière ligne est un ajustement explicite pour atteindre zéro.\n#Écriture retenue au café\nLéa retient le linéaire et la méthode directe. Au 31 décembre, elle débite Amortissements de 4 000 et crédite Matériel de 4 000. Le four figure au bilan pour 16 000. Le résultat baisse de 4 000 sans nouveau paiement bancaire.\n!Valeur comptable nette = coût initial − amortissements cumulés, en l’absence d’autres corrections.\n#Repérer une erreur\nAprès trois ans, la valeur attendue est 8 000. Si le grand livre montre 12 000, il manque 4 000 d’amortissements cumulés. Vérifie les dates de mise en service et les écritures antérieures avant de corriger.",
    [
      [
        "Machine de 26 000, revente estimée à 2 000, durée de six ans. Charge linéaire annuelle ?",
        4000,
        "(26 000 − 2 000) ÷ 6 = 4 000. Seule la base amortissable est répartie."
      ],
      [
        "Un véhicule coûte 30 000. Taux dégressif de 25 %. Quelle charge en deuxième année ?",
        5625,
        "Il reste 22 500 après la première année. 22 500 × 25 % = 5 625."
      ],
      [
        "Combien sort de la banque lors de la seule écriture annuelle d’amortissement ?",
        0,
        "L’écriture concerne la charge et la valeur du matériel. Le paiement a eu lieu à l’achat."
      ]
    ]
  ],
  "16.1": [
    "Retrouver la TVA dans un ticket de caisse",
    "Le Café des Ormes est assujetti et applique la méthode effective. Tous les montants sont en francs suisses. Le client règle le prix TTC. Pour mesurer les ventes du restaurant, il faut séparer la part qui revient à l’entreprise de la TVA facturée.\n#Choisir le taux avant de calculer\n|Situation en Suisse|Taux\n|Repas servi à table|8,1 %\n|Plat à emporter admissible, vente distincte et justifiée|2,6 %\n|Vin, même à emporter|8,1 %\n|Hébergement avec petit-déjeuner inclus|3,8 %\nPour les ventes mixtes, distingue les canaux dès la caisse et conserve les justificatifs. Dans le cas du café, les plats à emporter sont vendus sans service de restauration et les mesures d’organisation nécessaires sont supposées remplies.\n#Passer du prix net au ticket\nUn repas à 50 HT donne 50 × 0,081 = 4,05 de taxe. Le client paie 54,05. À l’inverse, le ticket contient déjà la taxe. Pour retrouver les 50, divise 54,05 par 1,081.\n!TTC = HT × (1 + taux). HT = TTC ÷ (1 + taux). TVA = TTC − HT. Dans ces formules, 8,1 % s’écrit 0,081.\n#Ventiler une journée de ventes\n|Canal|TTC|Diviseur|HT|TVA\n|Salle|1 081|1,081|1 000|81\n|À emporter|205,20|1,026|200|5,20\n|Total|1 286,20|—|1 200|86,20\nAppliquer 8,1 % aux 1 081 TTC donnerait 87,56 au lieu de 81. Le pourcentage s’applique au prix net. Pour extraire directement la taxe, multiplie le TTC par 8,1 ÷ 108,1.\n#Passer de la caisse aux comptes\nPour les ventes en salle, débite Caisse de 1 081. Crédite Ventes de 1 000 et TVA due de 81. Vérifie l’égalité des deux côtés. Le module suivant illustre le traitement du côté des achats.",
    [
      [
        "Un repas en salle coûte 162,15 TTC à 8,1 %. Quel est le montant HT ?",
        150,
        "162,15 ÷ 1,081 = 150. La taxe est de 12,15."
      ],
      [
        "Une commande à emporter admissible coûte 513 TTC à 2,6 %. Quelle TVA est incluse ?",
        13,
        "513 ÷ 1,026 = 500 HT. La différence vaut 13."
      ],
      [
        "Salle 200 HT et plats à emporter admissibles 100 HT. Quelle taxe totale ?",
        18.8,
        "200 × 0,081 + 100 × 0,026 = 16,20 + 2,60 = 18,80."
      ]
    ]
  ],
  "16.2": [
    "Du décompte TVA au bilan de clôture",
    "Le café établit des décomptes trimestriels selon la méthode effective. Les achats retenus sont affectés entièrement à des opérations ouvrant droit à déduction, avec justificatifs. Les autres charges de ce cas simplifié ne génèrent aucun impôt préalable déductible.\n#1 · Lire une facture fournisseur\nSur une facture de denrées à 1 026 TTC, débite Achats de 1 000 et Impôt préalable de 26. Crédite Fournisseurs de 1 026. Au paiement, débite Fournisseurs et crédite Banque pour 1 026. La déduction a déjà été enregistrée.\n#2 · Calculer le premier trimestre\nLe quart des ventes annuelles est réalisé chaque trimestre. Le premier comprend le four, le stock de départ et 8 750 d’achats courants. Le stock est acheté au lancement, avant le début du service.\n|Poste|HT|TVA\n|Salle à 8,1 %|25 000|2 025\n|À emporter à 2,6 %|5 000|130\n|Four à 8,1 %|20 000|1 620\n|Denrées à 2,6 %|13 750|357,50\n!TVA à verser = TVA sur les ventes − impôt préalable déductible. Premier trimestre, 2 155 − 1 977,50 = 177,50.\nDébite TVA due de 2 155 et crédite Décompte TVA du même montant. Débite ensuite Décompte TVA de 1 977,50 et crédite les comptes d’impôt préalable correspondants. Il reste une dette de 177,50. Au règlement, débite Décompte TVA et crédite Banque.\nSi le solde est négatif, le calcul donne une créance en faveur du café. Avec la méthode des taux de la dette fiscale nette, le calcul change. On applique le taux accordé par l’AFC au chiffre d’affaires TTC concerné, sans déduire une seconde fois les taxes sur les achats.\n#3 · Rapprocher les quatre trimestres\nChaque trimestre suivant, le café déduit 8 750 × 2,6 % = 227,50. Il doit donc 1 927,50 par trimestre. Total annuel, 177,50 + 3 × 1 927,50 = 5 960. Contrôle annuel indépendant, 8 620 de taxe sur les ventes moins 1 620 sur le four et 1 040 sur les denrées.\n#4 · Établir le compte de résultat annuel\n|Poste|CHF\n|Ventes HT en salle et à emporter|120 000\n|Marchandises consommées|−36 000\n|Marge brute|84 000\n|Personnel|−50 000\n|Loyer|−18 000\n|Amortissement du four|−4 000\n|Intérêts|−2 000\n|Bénéfice avant impôts|10 000\n#5 · Vérifier le bilan au 31 décembre\nLes clients et fournisseurs ont tout réglé, les trois premiers décomptes sont payés. Le quatrième reste dû. Aucun remboursement du prêt, retrait, dividende ou impôt direct n’est intégré.\n|Actif|CHF|Passif|CHF\n|Banque|71 927,50|Emprunt|20 000\n|Stock|4 000|TVA à payer|1 927,50\n|Four net|16 000|Capital|60 000\n|—|—|Bénéfice|10 000\n|Total|91 927,50|Total|91 927,50\nRetrouve la banque en partant de 80 000 de financement. Ajoute 128 620 de ventes TTC. Retire 21 620 pour le four, 41 040 pour toutes les denrées, 70 000 de personnel, loyer et intérêts, puis 4 032,50 de TVA déjà versée. Le solde est bien de 71 927,50. Après le dernier paiement de TVA, il restera 70 000 si rien d’autre ne bouge.",
    [
      [
        "Un trimestre affiche 3 240 de TVA sur ventes et 1 815 déductibles. Montant à verser ?",
        1425,
        "3 240 − 1 815 = 1 425. Seul le solde est à payer."
      ],
      [
        "TVA sur ventes 950, impôt préalable 1 240. Quel est le solde signé, négatif pour une créance ?",
        -290,
        "950 − 1 240 = −290. L’entreprise détient une créance de 290."
      ],
      [
        "Cas final. Si le loyer annuel augmente de 3 000, toutes choses égales, quel bénéfice avant impôts reste-t-il ?",
        7000,
        "120 000 − 36 000 − 50 000 − 21 000 − 4 000 − 2 000 = 7 000. La TVA à payer reste inchangée dans nos hypothèses."
      ]
    ]
  ]
};
function accountingView(id,article,controls){
 const [title,body,tasks]=accountingLessons[id];
 const root=document.createElement("div");
 root.className="accounting";
 function el(parent,tag,value){
   const node=document.createElement(tag);
   if(value!=null) node.textContent=value;
   parent.append(node);return node;
 }
 const tabs=el(root,"div");tabs.className="lesson-tabs";
 const course=el(root,"div"), practice=el(root,"div");
 root.append(article);
 const panels=[course,article,practice];
 function select(i){
   panels.forEach((p,j)=>{p.hidden=i!==j;tabs.children[j].setAttribute("aria-pressed",i===j)});
 }
 ["Cours détaillé","Fiche de révision","Exercices corrigés"].forEach((name,i)=>tabs.append(syllabusButton(name,()=>select(i))));
 el(course,"small","COMPLÉMENT PÉDAGOGIQUE · CAS FICTIF · CHF");
 el(course,"h2",title);
 let table,section=course;
 for(const line of body.split("\n")){
   const val=line.slice(1);
   if(line.startsWith("|")){
     const first=!table;
     if(first) table=el(el(section,"div"),"table");
     const row=el(table,"tr");
     val.split("|").forEach(v=>el(row,first?"th":"td",v));
     continue;
   }
   table=null;
   if(line.startsWith("#")){section=el(course,"section");el(section,"h3",val)}
   else if(line.startsWith("@")){el(section,"h4",val).className="t-account"}
   else if(line.startsWith("!"))el(section,"p",val).className="lesson-rule";
   else el(section,"p",line);
 }
 const refs=el(course,"aside");
 el(refs,"strong","Références suisses · exemples et calculs originaux");
 const links=id.startsWith("15")?[
 ["CO · art. 957 à 960c","https://www.fedlex.admin.ch/eli/cc/27/317_321_377/fr#art_957"],
 ["Portail PME · comptabilité","https://www.kmu.admin.ch/fr/acquerir-des-connaissances-en-comptabilite"]]:[
 ["LTVA · art. 25, 28, 36 et 37","https://www.fedlex.admin.ch/eli/cc/2009/615/fr#art_25"],
 ["AFC · taux de TVA","https://www.estv.admin.ch/fr/taux-de-la-tva-suisse"],
 ["AFC · dette fiscale nette","https://www.estv.admin.ch/fr/tva-taux-de-la-dette-fiscale-nette-et-taux-forfaitaires"]];
 for(const [name,url] of links){let a=el(refs,"a",name);a.href=url;a.target="_blank";a.rel="noopener"}
 const score=el(practice,"strong"),solved=new Set();
 function refresh(){score.textContent=solved.size+" / "+tasks.length+" réponses justes · séance en cours"}
 refresh();
 tasks.forEach(([question,answer,solution],i)=>{
   const form=el(practice,"form");
   el(form,"strong","Exercice "+(i+1));
   const label=el(form,"label",question);
   const input=el(label,"input");input.placeholder="Montant en CHF";input.inputMode=answer<0?"text":"decimal";
   el(form,"button","Vérifier").type="submit";
   const message=el(form,"p");message.setAttribute("role","status");
   const details=el(form,"details");el(details,"summary","Afficher le corrigé");el(details,"p",solution);
   input.oninput=()=>{message.textContent="";solved.delete(i);refresh()};
   form.onsubmit=e=>{
     e.preventDefault();
     const value=input.value.trim().replace(/−/g,"-").replace(/(\d)[\s'’](?=\d{3}(?:[\s'’.,]|$))/g,"$1").replace(",",".");
     if(!/^-?\d+(?:\.\d{1,2})?$/.test(value)){message.textContent="Entre un montant, par exemple 1250,50.";return}
     if(Number(value)===answer){solved.add(i);message.textContent="Correct. Consulte le corrigé pour vérifier ta méthode."}
     else message.textContent="À recalculer. Vérifie les montants et le signe, ou ouvre le corrigé.";
     refresh();
   };
 });
 const term=studyText(study.q.trim());
 const target=term&&article.querySelector("mark")?1:term&&studyText(body+" "+title).includes(term)?0:term&&tasks.some(t=>studyText(t[0]).includes(term))?2:study.filter==="warning"?1:0;
 select(target);
 const jump=controls.querySelector("button:nth-child(3)");
 if(jump)jump.onclick=()=>{select(1);article.querySelector("mark").scrollIntoView({block:"center"})};
 return root;
}
function accountingLines(id){
 const lesson=accountingLessons[id];
 return lesson?[lesson[0],...lesson[1].split("\n").map(line=>line.replace(/[|#@!]/g," ").trim()),...lesson[2].map(t=>t[0])]:[];
}


// --- INTERFACE (Study Lab) ---
// Quiz-TA et cafetier-suisse partagent l'origine olliris.github.io (mêmes clés examHistory / markedQuestions).
// Le tableau de bord n'utilise que les entrées propres au cafetier, sans rien effacer.
function ownExams() { return examHistory.filter(function(x) { return x && typeof x === "object" && Array.isArray(x.themes); }); }
function ownMarked() { if (!quiz.length) return markedQuestions; var mine = new Set(quiz.map(function(q) { return q.question; })); return markedQuestions.filter(function(m) { return mine.has(m.question); }); }

function setNav(name) {
  document.querySelectorAll("[data-nav]").forEach(function(b) {
    var on = b.getAttribute("data-nav") === name;
    b.classList.toggle("active", on);
    if (on) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current");
  });
}
function setSession(on) { document.body.classList.toggle("in-session", !!on); }
function toggleTheme() {
  var r = document.documentElement;
  var cur = r.getAttribute("data-theme") || (window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
  var next = cur === "dark" ? "light" : "dark";
  r.setAttribute("data-theme", next);
  try { localStorage.setItem("study-lab-theme", next); } catch (e) {}
}

function renderHome() {
  var el = document.getElementById("homeDash");
  if (!el) return;
  var keys = Object.keys(localStorage).filter(function(k) { return k.indexOf("study:") === 0; });
  var done = keys.filter(function(k) { return localStorage.getItem(k) === "done"; }).length;
  var review = keys.filter(function(k) { return localStorage.getItem(k) === "review"; }).length;
  var stats = quiz.length ? getQuestionStats(quiz) : { answered: 0, correct: 0 };
  var exams = ownExams(), last = exams[exams.length - 1], marked = ownMarked();
  var lastPage = localStorage.getItem("syllabusLastPage");
  var pct = function(n, d) { return d ? Math.round(100 * n / d) : 0; };
  var h = "";
  h += "<section class='launch'><div><span class='kicker'>" + (lastPage ? "Reprendre où tu t'es arrêté" : "Commencer par la théorie") + "</span><small>Syllabus · fiches de synthèse</small><h2>" + (lastPage ? "Fiche " + lastPage : "Thème 1 · Cadre légal genevois") + "</h2><button class='go' onclick='resumeSyllabus()'>" + (lastPage ? "Reprendre la fiche" : "Ouvrir le syllabus") + " &nbsp;→</button></div></section>";
  h += "<div class='kpis'>";
  h += "<div class='kpi'><span>Fiches maîtrisées</span><strong>" + done + "</strong><small>" + review + " à revoir</small></div>";
  h += "<div class='kpi'><span>Questions répondues</span><strong>" + stats.answered + " <em>/ " + (quiz.length || "…") + "</em></strong><div class='bar'><span style='width:" + pct(stats.answered, quiz.length) + "%'></span></div></div>";
  h += "<div class='kpi'><span>Réussite aux QCM</span><strong>" + (stats.answered ? pct(stats.correct, stats.answered) + " %" : "—") + "</strong><small>" + stats.correct + " justes sur " + stats.answered + "</small></div>";
  h += "<div class='kpi'><span>Questions marquées</span><strong>" + marked.length + "</strong><small>à retravailler</small></div>";
  h += "</div><div class='cols'>";
  h += "<section class='panel'><h2>S'entraîner</h2><p class='muted'>QCM par thème ou par module, avec explication après chaque réponse.</p><div class='actions'><button class='primary' onclick='chooseExerciseRange()'>Choisir des QCM</button>" + (marked.length ? "<button onclick='showMarkedQuestions()'>⚑ Retravailler " + marked.length + "</button>" : "") + "</div></section>";
  h += "<section class='panel'><h2>Dernier examen blanc</h2>";
  if (last) {
    h += "<p><span class='chip " + (last.passed ? "ok" : "ko") + "'>" + (last.passed ? "Réussi" : "Non réussi") + "</span></p><div class='phasebars'>";
    last.themes.forEach(function(t) { h += "<div class='pbar'><span>Thème " + t.theme + "</span><div class='bar " + (t.grade < 4 ? "bad" : "") + "'><span style='width:" + Math.round(t.percentage) + "%'></span></div><b>" + t.grade + "/6</b></div>"; });
    h += "</div>";
  } else h += "<p class='muted'>Aucun examen blanc terminé. Cinq thèmes, chacun noté sur 6 : il faut au moins 4 partout.</p>";
  h += "<div class='actions'><button class='primary' onclick='showExamIntro()'>Préparer l'examen</button><button onclick='showHistory()'>Historique</button></div></section></div>";
  el.innerHTML = h;
}

function resumeSyllabus() {
  var id = localStorage.getItem("syllabusLastPage");
  showSyllabus();
  if (!id) return;
  var tries = 0;
  (function wait() {
    if (syllabusPages.length) { var i = syllabusPages.findIndex(function(p) { return p.module.id === id; }); if (i >= 0) openSyllabusPage(i); return; }
    if (++tries < 50) setTimeout(wait, 100);
  })();
}

document.addEventListener("DOMContentLoaded", function() { setNav("home"); renderHome(); });
