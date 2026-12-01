async function loadCatalog() {
  const response = await fetch("data/catalog.json");
  catalog = await response.json();
}

async function reloadCatalog(type = "all") {
  let hasSubtitleFiles = false;
  if (type === "films" || type === "nouveaux") {
    const checkResponse = await fetch(
      "http://localhost:9876/check-nouveaux-films-files",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({}),
      },
    );
    const checkResult = await checkResponse.json();
    if (checkResult.blockingFiles.length > 0) {
      alert("Pensez à vérifier les fichiers.");
      return;
    }
    hasSubtitleFiles = checkResult.subtitleFiles.length > 0;
  }
  openScanModal();
  document.getElementById("scanTitle").textContent =
    type === "films"
      ? "Scan des films en cours..."
      : type === "nouveaux"
        ? "Scan rapide en cours..."
        : type === "series"
          ? "Scan des séries en cours..."
          : "Scan des disques en cours...";
  await new Promise((resolve) => setTimeout(resolve, 500));
  const scanLog = document.getElementById("scanLog");
  scanLog.textContent = hasSubtitleFiles
    ? "Attention : pensez à vérifier les sous-titres.\n\n"
    : "";
  const response = await fetch("http://localhost:9876/refresh-catalog", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      type,
    }),
  });
  if (!response.ok) {
    const log = await response.text();
    alert(log);
    console.error(log);
    return;
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  while (true) {
    const { value, done } = await reader.read();
    if (done) {
      break;
    }
    scanLog.textContent += decoder.decode(value, {
      stream: true,
    });
    scanLog.scrollTop = scanLog.scrollHeight;
  }
  scanLog.textContent += decoder.decode();
  document.getElementById("scanTitle").textContent =
    type === "films"
      ? "Scan des films terminé"
      : type === "nouveaux"
        ? "Scan rapide terminé"
        : type === "series"
          ? "Scan des séries terminé"
          : "Scan des disques terminé";
  await loadCatalog();
  updateStats();
  if (currentPage === "films" && typeof renderFilms === "function") {
    renderFilms();
  }
  if (currentPage === "series" && typeof renderSeries === "function") {
    renderSeries();
  }
  if (
    currentPage === "episodes" &&
    currentSerie &&
    typeof showSerieDetails === "function"
  ) {
    showSerieDetails(currentSerie, currentSeason);
  }
}

function isFilmNouveau(film) {
  const files = film.groupFiles?.length ? film.groupFiles : [film];
  return files.some((file) =>
    /^\/[^/]+_Films\/- Nouveaux\//i.test(file.fichier || ""),
  );
}
function isFilmNouveaute(film) {
  return !film.titreTmdb || isFilmNouveau(film);
}

function getFilmGroupKey(film) {
  return film.tmdbId
    ? `tmdb:${film.tmdbId}`
    : `title:${film.titre}|${film.annee || ""}`;
}

function isFilmGroupDuplicate(files) {
  const hasExactDuplicate = files.some((file) => file.doublonExact);
  const hasVoVfFile = files.some((file) => {
    const audioLanguages = Array.isArray(file.languesAudio)
      ? file.languesAudio
      : Array.isArray(file.technique?.audio)
        ? file.technique.audio.map((track) => track.langue).filter(Boolean)
        : [];
    return (
      (Array.isArray(file.langue) &&
        file.langue.includes("VO") &&
        file.langue.includes("VF")) ||
      (audioLanguages.includes("eng") && audioLanguages.includes("fre"))
    );
  });
  return (
    hasExactDuplicate ||
    (hasVoVfFile && files.length > 1) ||
    files.length >= FILTER_DOUBLONS_NB_FICHIERS
  );
}

function bindStatFilterRow(elementId, count, options = {}) {
  const element = document.getElementById(elementId);
  if (!element) {
    return;
  }
  if (count !== null && count !== undefined) {
    setText(elementId, count);
    if (options.singularLabel) {
      const pluralLabel = options.pluralLabel || options.singularLabel;
      const label = count > 1 ? ` ${pluralLabel}` : ` ${options.singularLabel}`;
      if (element.nextSibling) {
        element.nextSibling.textContent = label;
      } else {
        element.after(document.createTextNode(label));
      }
    }
  }
  const statRow = element.closest(".sidebar-stat");
  if (!statRow) {
    return;
  }
  const shouldHide = Boolean(options.hideWhenZero) && count === 0;
  statRow.style.display = shouldHide ? "none" : "";
  if (shouldHide || !options.ajouts) {
    statRow.style.cursor = "default";
    statRow.title = "";
    statRow.onclick = null;
    return;
  }
  statRow.style.cursor = "pointer";
  statRow.title = options.title || "";
  statRow.onclick = () => {
    if (typeof options.onClick === "function") {
      options.onClick();
      return;
    }
    if (typeof selectAjouts === "function") {
      selectAjouts(options.ajouts);
    }
  };
}

function updateStats() {
  if (!catalog) {
    return;
  }

  const collections = new Map();
  for (const film of catalog.films) {
    if (!film.collectionId || !film.collectionNom) {
      continue;
    }
    if (!collections.has(film.collectionId)) {
      collections.set(film.collectionId, []);
    }
    collections.get(film.collectionId).push(film);
  }

  const collectionList = [...collections.values()].filter((films) => {
    const uniqueFilms = new Set();

    for (const film of films) {
      const key = film.tmdbId
        ? `tmdb:${film.tmdbId}`
        : `title:${film.titre}|${film.annee || ""}`;

      uniqueFilms.add(key);
    }

    return uniqueFilms.size >= 1;
  });

  const collectionsCount = collectionList.length;
  const collectionFiles = catalog.films.filter(
    (film) => film.collectionId && film.fichier,
  );

  const collectionFilms = new Set();
  for (const film of collectionFiles) {
    const key = film.tmdbId
      ? `tmdb:${film.tmdbId}`
      : `title:${film.titre}|${film.annee || ""}`;
    collectionFilms.add(key);
  }
  const collectionFilmsCount = collectionFilms.size;
  const collectionsSize = collectionFiles.reduce(
    (total, film) => total + (Number(film.taille) || 0),
    0,
  );

  const groupedFilms = new Set();
  const filmsOutsideCollections = catalog.films.filter(
    (film) => (!film.collectionId || !film.collectionNom) && film.fichier,
  );
  for (const film of filmsOutsideCollections) {
    const groupKey = film.tmdbId
      ? `tmdb:${film.tmdbId}`
      : `title:${film.titre}|${film.annee || ""}`;
    groupedFilms.add(groupKey);
  }
  const filmsCount = groupedFilms.size;
  const filmsSize = filmsOutsideCollections.reduce(
    (total, film) => total + (Number(film.taille) || 0),
    0,
  );

  const allFilmsWithFiles = new Set();
  for (const film of catalog.films) {
    if (!film.fichier && !film.nomFichier) {
      continue;
    }
    const key = getFilmGroupKey(film);
    allFilmsWithFiles.add(key);
  }
  const allFilmsCount = allFilmsWithFiles.size;

  const nouveautes = catalog.films.filter(isFilmNouveaute);
  const nouveautesFilms = new Set();
  for (const film of nouveautes) {
    const key = film.tmdbId
      ? `tmdb:${film.tmdbId}`
      : `title:${film.titre}|${film.annee || ""}`;
    nouveautesFilms.add(key);
  }
  const nouveautesCount = nouveautesFilms.size;
  const downloadIds = Array.isArray(catalog.telechargements)
    ? [
        ...new Set(
          catalog.telechargements.map((id) => Number(id)).filter(Boolean),
        ),
      ]
    : [];
  const telechargementsCount = downloadIds.length;

  const currentYear = new Date().getFullYear();
  const missingFilms = new Set();
  const filmsWithFiles = new Set();
  for (const film of catalog.films) {
    const key = film.tmdbId
      ? `tmdb:${film.tmdbId}`
      : `title:${film.titre}|${film.annee || ""}`;
    if (film.fichier || film.nomFichier) {
      filmsWithFiles.add(key);
    }
  }
  for (const film of catalog.films) {
    if (film.fichier || film.nomFichier || film.ignoreInCollection) {
      continue;
    }
    const isFutureFilm =
      film.anneeTmdb !== null &&
      film.anneeTmdb !== undefined &&
      Number(film.anneeTmdb) >= currentYear;
    if (isFutureFilm) {
      continue;
    }
    const key = film.tmdbId
      ? `tmdb:${film.tmdbId}`
      : `title:${film.titre}|${film.annee || ""}`;
    if (!filmsWithFiles.has(key)) {
      missingFilms.add(key);
    }
  }
  const manquantsCount = missingFilms.size;

  const aCompleterCount =
    currentPage === "series"
      ? catalog.series.filter((serie) => serie.hasMissingEpisodes).length
      : collectionList.filter((films) => {
          const eligibleFilms = new Set();
          const ownedFilms = new Set();
          for (const film of films) {
            const key = getFilmGroupKey(film);
            const isFutureFilm =
              film.anneeTmdb !== null &&
              film.anneeTmdb !== undefined &&
              Number(film.anneeTmdb) >= currentYear;
            if (!isFutureFilm && !film.ignoreInCollection) {
              eligibleFilms.add(key);
            }
            if (film.nomFichier) {
              ownedFilms.add(key);
            }
          }
          return [...eligibleFilms].some((key) => !ownedFilms.has(key));
        }).length;

  let aDeplacerCount = 0;
  if (typeof filmNormalization !== "undefined") {
    const moveGroups = new Map();
    for (const file of catalog.films) {
      if (!file.fichier && !file.nomFichier) {
        continue;
      }
      const key = getFilmGroupKey(file);
      if (!moveGroups.has(key)) {
        moveGroups.set(key, []);
      }
      moveGroups.get(key).push(file);
    }
    aDeplacerCount = [...moveGroups.values()].filter((files) =>
      files.some((file) => {
        const normalizedPath = filmNormalization.getNormalizedFilmPath(file);
        return (
          file.fichier &&
          file.fichier.replaceAll("\\", "/") !==
            normalizedPath?.replaceAll("\\", "/")
        );
      }),
    ).length;
  }

  const allFileGroups = new Map();
  for (const film of catalog.films) {
    if (!film.fichier && !film.nomFichier) {
      continue;
    }
    const key = getFilmGroupKey(film);
    if (!allFileGroups.has(key)) {
      allFileGroups.set(key, []);
    }
    allFileGroups.get(key).push(film);
  }
  const doublonsCount = [...allFileGroups.values()].filter(
    isFilmGroupDuplicate,
  ).length;

  const erreursCount =
    typeof getMetadataErrorCount === "function" ? getMetadataErrorCount() : 0;

  const actionCountsMap = {
    Nouveautés: {
      count: nouveautesCount,
      singular: "Nouveauté",
      plural: "Nouveautés",
    },
    "À télécharger": {
      count: telechargementsCount,
      singular: "À télécharger",
      plural: "À télécharger",
    },
    "À compléter": {
      count: aCompleterCount,
      singular: "À compléter",
      plural: "À compléter",
    },
    Manquants: {
      count: manquantsCount,
      singular: "Manquant",
      plural: "Manquants",
    },
    "À déplacer": {
      count: aDeplacerCount,
      singular: "À déplacer",
      plural: "À déplacer",
    },
    Doublons: { count: doublonsCount, singular: "Doublon", plural: "Doublons" },
    Erreurs: { count: erreursCount, singular: "Erreur", plural: "Erreurs" },
  };

  document
    .querySelectorAll("#actionsFilters .sidebar-link[data-actions]")
    .forEach((button) => {
      const actionName = button.dataset.actions;
      const action = actionCountsMap[actionName];
      const countSpan = button.querySelector("span");
      if (countSpan && action) {
        countSpan.textContent = action.count;
        const label = action.count <= 1 ? action.singular : action.plural;
        const textNode = [...button.childNodes].find(
          (node) => node.nodeType === Node.TEXT_NODE,
        );
        if (textNode) {
          textNode.textContent = ` ${label}`;
        }
      }
    });
  const seriesCount = catalog.series.length;
  const episodesCount = countEpisodes();

  let seriesSize = 0;
  for (const serie of catalog.series) {
    for (const saison of serie.saisons) {
      for (const episode of saison.episodes) {
        seriesSize += Number(episode.taille) || 0;
      }
    }
  }
  setText(
    "homeFilmsStats",
    `${filmsCount} films • ${formatMediaSize(filmsSize)}`,
  );
  setText(
    "homeCollectionsStats",
    `${collectionsCount} collections • ${collectionFilmsCount} films • ${formatMediaSize(collectionsSize)}`,
  );
  setText("sideCollections", collectionsCount);
  setText("statFilms", filmsCount);
  setText("statNouveautes", `${nouveautesCount} nouveautés`);
  const statNouveautesEl = document.getElementById("statNouveautes");
  if (statNouveautesEl) {
    const statRow = statNouveautesEl.closest(".sidebar-stat");
    if (statRow) {
      statRow.style.display = nouveautesCount > 0 ? "" : "none";
    }
  }
  setText("statSeries", seriesCount);
  setText("statEpisodes", episodesCount);

  const isExpandedScope =
    (typeof currentStudio !== "undefined" && currentStudio !== "all") ||
    (typeof currentAjouts !== "undefined" && currentAjouts !== "all");

  const sideCollectionsElt = document.getElementById("sideCollections");
  const sideCollectionsRow = sideCollectionsElt?.closest(".sidebar-stat");
  if (sideCollectionsElt && sideCollectionsRow) {
    if (isExpandedScope) {
      bindStatFilterRow("sideCollections", collectionsCount, {
        ajouts: "all",
        singularLabel:
          currentPage === "collections" ? "Collection" : "Collection au total",
        pluralLabel:
          currentPage === "collections"
            ? "Collections"
            : "Collections au total",
        title: "Afficher toutes les collections",
        onClick: () => {
          sessionStorage.setItem("allStatTarget", "collections");
          if (typeof selectAjouts === "function") {
            selectAjouts("all");
          }
        },
      });
    } else if (
      currentPage === "films" &&
      (typeof isCollectionContextActive !== "function" ||
        !isCollectionContextActive())
    ) {
      sideCollectionsRow.style.display = "";
      sideCollectionsRow.style.cursor = "pointer";
      sideCollectionsRow.title = "Afficher tous les films";
      sideCollectionsRow.innerHTML =
        '<span id="sideCollections" style="display: none;"></span>Hors collection';

      sideCollectionsRow.onclick = () => {
        sessionStorage.setItem("allStatTarget", "films");
        if (typeof selectAjouts === "function") {
          selectAjouts("all");
        }
      };
    } else {
      bindStatFilterRow("sideCollections", collectionsCount, {
        ajouts: "all",
        singularLabel: "Collection",
        pluralLabel: "Collections",
        title: "Afficher toutes les collections",
        onClick: () => {
          sessionStorage.setItem("allStatTarget", "collections");
          if (
            currentPage === "film-detail" ||
            (currentPage === "films" &&
              typeof isCollectionContextActive === "function" &&
              isCollectionContextActive())
          ) {
            if (typeof setActiveCollectionContext === "function") {
              setActiveCollectionContext();
            }
            if (typeof saveSidebarFiltersState === "function") {
              saveSidebarFiltersState({ ajouts: "all" });
            }
            window.location.href = "collections.html";
            return;
          }
          if (typeof selectAjouts === "function") {
            selectAjouts("all");
          }
        },
      });
    }
  }

  const sideFilmsElt = document.getElementById("sideFilms");
  const sideFilmsRow = sideFilmsElt?.closest(".sidebar-stat");
  if (sideFilmsElt && sideFilmsRow) {
    const sideFilmsCount =
      currentPage === "collections"
        ? collectionFilmsCount
        : isExpandedScope
          ? allFilmsCount
          : filmsCount;
    bindStatFilterRow("sideFilms", sideFilmsCount, {
      ajouts: "all",
      singularLabel:
        isExpandedScope && currentPage !== "collections"
          ? "Film au total"
          : "Film",
      pluralLabel:
        isExpandedScope && currentPage !== "collections"
          ? "Films au total"
          : "Films",
      title:
        currentPage === "collections"
          ? "Afficher toutes les collections"
          : "Afficher tous les films",
      onClick: () => {
        sessionStorage.setItem("allStatTarget", "films");
        if (typeof selectAjouts === "function") {
          selectAjouts("all");
        }
      },
    });
  }

  bindStatFilterRow("sideSeries", seriesCount, {
    ajouts: "all",
    singularLabel: "Série",
    pluralLabel: "Séries",
    title: "Afficher toutes les séries",
  });
  setText("sideEpisodes", episodesCount);
  bindStatFilterRow("sideNouveautes", nouveautesCount, {
    ajouts: "Nouveautés",
    singularLabel: "Nouveauté",
    pluralLabel: "Nouveautés",
    title: "Filtrer par Nouveautés",
  });
  bindStatFilterRow("sideTelechargements", telechargementsCount, {
    ajouts: "À télécharger",
    singularLabel: "À télécharger",
    title: "Afficher les films à télécharger",
  });
  bindStatFilterRow("sideACompleter", aCompleterCount, {
    ajouts: "À compléter",
    singularLabel: "À compléter",
    title: "Filtrer par À compléter",
  });
  bindStatFilterRow("sideManquants", manquantsCount, {
    ajouts: "Manquants",
    singularLabel: "Manquant",
    pluralLabel: "Manquants",
    hideWhenZero: true,
    title: "Afficher les films manquants",
  });
  bindStatFilterRow("sideADeplacer", aDeplacerCount, {
    ajouts: "À déplacer",
    singularLabel: "À déplacer",
    title: "Filtrer par À déplacer",
  });
  bindStatFilterRow("sideDoublons", doublonsCount, {
    ajouts: "Doublons",
    singularLabel: "Doublon",
    pluralLabel: "Doublons",
    title: "Filtrer par Doublons",
  });
  bindStatFilterRow("sideErreurs", erreursCount, {
    ajouts: "Erreurs",
    singularLabel: "Erreur",
    pluralLabel: "Erreurs",
    title: "Filtrer par Erreurs",
  });
  setText(
    "homeSeriesStats",
    `${seriesCount} séries • ${episodesCount} épisodes • ${formatMediaSize(seriesSize)}`,
  );

  setText(
    "homeLibrarySize",
    `Accédez à ${formatMediaSize(collectionsSize + filmsSize + seriesSize)} de medias.`,
  );
  updateStorageStats();
  updateStatsHighlight();
}

function updateStatsHighlight() {
  if (typeof currentAjouts === "undefined") {
    return;
  }
  const isCollectionsAll =
    currentPage === "collections" &&
    currentAjouts === "all" &&
    sessionStorage.getItem("allStatTarget") !== "films";
  const activeMap = [
    { id: "sideCollections", active: isCollectionsAll },
    {
      id: "sideFilms",
      active:
        currentAjouts === "all" &&
        !isCollectionsAll &&
        currentPage !== "series",
    },
    {
      id: "sideSeries",
      active: currentPage === "series" && currentAjouts === "all",
    },
    { id: "sideNouveautes", active: currentAjouts === "Nouveautés" },
    { id: "sideTelechargements", active: currentAjouts === "À télécharger" },
    { id: "sideACompleter", active: currentAjouts === "À compléter" },
    { id: "sideManquants", active: currentAjouts === "Manquants" },
    { id: "sideADeplacer", active: currentAjouts === "À déplacer" },
    { id: "sideDoublons", active: currentAjouts === "Doublons" },
    { id: "sideErreurs", active: currentAjouts === "Erreurs" },
  ];
  for (const { id, active } of activeMap) {
    const statRow = document.getElementById(id)?.closest(".sidebar-stat");
    if (statRow) {
      statRow.classList.toggle("sidebar-stat-active", active);
    }
  }
}

function updateStorageStats() {
  const containers = document.querySelectorAll(
    "#homeStorageStats, #sidebarStorageStats",
  );
  if (!containers.length || !catalog.stockage) {
    return;
  }
  for (const container of containers) {
    container.innerHTML = "";
    for (const stockage of catalog.stockage) {
      const gigaBytes = stockage.espaceLibre / (1024 * 1024 * 1024);
      const level =
        gigaBytes >= 150 ? "green" : gigaBytes >= 40 ? "orange" : "red";
      const item = document.createElement("span");
      item.className = `storage-item storage-${level}`;
      item.innerHTML = `${stockage.lecteur}: ${formatMediaSize(stockage.espaceLibre)}`;
      container.appendChild(item);
    }
  }
}
function formatMediaSize(size) {
  const megaBytes = size / (1024 * 1024);
  const gigaBytes = size / (1024 * 1024 * 1024);
  const teraBytes = size / (1024 * 1024 * 1024 * 1024);
  if (teraBytes >= 1) {
    return `${teraBytes.toFixed(2).replace(".", ",")} To`;
  }
  if (gigaBytes >= 1) {
    return `${Math.round(gigaBytes)} Go`;
  }
  return `${Math.round(megaBytes)} Mo`;
}

function countEpisodes() {
  let count = 0;
  for (const serie of catalog.series) {
    for (const saison of serie.saisons) {
      count += saison.episodes.length;
    }
  }
  return count;
}
function openScanModal() {
  const modal = document.getElementById("scanModal");
  const header = modal.querySelector(".tmdb-modal-header");
  if (!header.querySelector(".tmdb-modal-close")) {
    const closeButton = document.createElement("button");
    closeButton.className = "tmdb-modal-close";
    closeButton.textContent = "×";
    closeButton.onclick = closeScanModal;
    header.appendChild(closeButton);
  }
  const oldCloseButton = [...modal.querySelectorAll("button")].find(
    (button) => button.textContent.trim() === "Fermer",
  );
  if (oldCloseButton) {
    oldCloseButton.style.display = "none";
  }
  modal.onclick = (event) => {
    if (event.target === modal) {
      closeScanModal();
    }
  };
  modal.classList.remove("hidden");
}
function closeScanModal() {
  document.getElementById("scanModal").classList.add("hidden");
}

function showDetectionPopup() {
  const results = [];
  const filmsX = catalog.films.filter((film) =>
    film.fichier?.startsWith("Z:/01_Films/"),
  );

  for (const filmX of filmsX) {
    const matches = catalog.films.filter(
      (film) =>
        film !== filmX &&
        film.taille === filmX.taille &&
        film.fichier?.startsWith("Y:/02_Films/"),
    );
    if (matches.length > 0) {
      results.push(filmX);
      for (const match of matches) {
        results.push(match);
      }
    }
  }
  results.sort((a, b) => {
    const isAZ = a.fichier.startsWith("Z:/01_Films/");
    const isBZ = b.fichier.startsWith("Z:/01_Films/");

    if (isAZ && isBZ) {
      const folderA = a.fichier.substring(0, a.fichier.lastIndexOf("/"));

      const folderB = b.fichier.substring(0, b.fichier.lastIndexOf("/"));

      const folderCompare = folderA.localeCompare(folderB, "fr");

      if (folderCompare !== 0) {
        return folderCompare;
      }
    }

    if (a.taille !== b.taille) {
      return a.taille - b.taille;
    }

    const driveOrder = {
      Z: 0,
      Y: 1,
    };

    return driveOrder[a.fichier[0]] - driveOrder[b.fichier[0]];
  });
  let text = "";
  let previousSize = null;
  for (const film of results) {
    const sizeKo = Math.round((film.taille || 0) / 1024);
    if (previousSize !== null && previousSize !== film.taille) {
      text += "\n";
    }
    text += `${sizeKo} | ${film.fichier}\n`;
    previousSize = film.taille;
  }
  document.getElementById("scanTitle").textContent = "Détection X";
  document.getElementById("scanLog").textContent = text || "Aucun résultat";

  openScanModal();
}
