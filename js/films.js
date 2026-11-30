let filmSearchSites = [];
async function initFilmsPage() {
  currentPage = "films";

  initSidebarToggle();
  updateUserGreeting();
  await isMediaServerAvailable();
  await loadCatalog();
  await loadFilmSearchConfig();

  initFiltersSidebar();
  initLanguageFilters();

  updateStats();
  initResumeButtons();
  updateResumeButtons();

  //------------------------------
  // SET MAIN SEARCH
  //------------------------------
  document.getElementById("searchInput").value = loadSearchText();
  currentSearch = loadSearchText();
  document.addEventListener("click", (event) => {
    if (
      event.target.closest(
        ".nav-button, #topbarContainer a, #topbarContainer button",
      )
    ) {
      document.getElementById("searchInput")?.blur();
    }
  });

  const searchInput = document.getElementById("searchInput");
  searchInput.addEventListener("focus", () => {
    searchInput.select();
  });

  //------------------------------
  // SET SIDE FILTERS
  //------------------------------
  const state = loadSidebarFiltersState();
  currentAjouts = state.ajouts ?? "all";
  currentGenre = state.genre ?? "all";
  currentType = state.type ?? "all";
  currentStudio = state.studio ?? "all";
  currentLanguage = state.language ?? "all";
  currentQuality = state.quality ?? "all";
  sortRecent = Boolean(state.sortRecent);

  window.selectedCollectionId = isCollectionContextActive()
    ? sessionStorage.getItem("selectedCollectionId")
    : null;
  const resumeFilmButton = document.getElementById("resumeFilmButton");
  resumeFilmButton?.classList.toggle(
    "resume-button-list",
    !isCollectionContextActive(),
  );
  if (isCollectionContextActive()) {
    document
      .querySelector('.nav-button[data-page="films"]')
      ?.classList.remove("active");
    document
      .querySelector('.nav-button[data-page="collections"]')
      ?.classList.add("active");
  }

  const sideCollectionsEl = document.getElementById("sideCollections");
  const sideCollectionsRow = sideCollectionsEl?.closest(".sidebar-stat");
  const isExpandedScope =
    (typeof currentStudio !== "undefined" && currentStudio !== "all") ||
    (typeof currentAjouts !== "undefined" && currentAjouts !== "all");

  const collectionsMap = new Map();
  for (const film of catalog.films) {
    if (!film.collectionId || !film.collectionNom) {
      continue;
    }
    if (!collectionsMap.has(film.collectionId)) {
      collectionsMap.set(film.collectionId, []);
    }
    collectionsMap.get(film.collectionId).push(film);
  }
  const collectionsCount = collectionsMap.size;

  if (sideCollectionsEl && sideCollectionsRow && isExpandedScope) {
    sideCollectionsRow.style.display = "";
    const collectionsLabel = isExpandedScope
      ? collectionsCount > 1
        ? "Collections au total"
        : "Collection au total"
      : collectionsCount > 1
        ? "Collections"
        : "Collection";
    sideCollectionsRow.innerHTML = `<span id="sideCollections">${collectionsCount}
      </span> ${collectionsLabel}`;
  }
  updateSidebarTitle("ajoutsTitle", "SELECTION", currentAjouts);
  updateSidebarTitle("actionsTitle", "ACTIONS", currentAjouts);
  updateSidebarTitle("genreTitle", "GENRE", currentGenre);
  updateSidebarTitle("typeTitle", "TYPE", currentType);
  updateSidebarTitle("studioTitle", "STUDIO", currentStudio);
  updateSidebarTitle("languageTitle", "LANGUE", currentLanguage);
  updateSidebarTitle("qualityTitle", "QUALITÉ", currentQuality);

  //------------------------------
  // SET LANGUAGE FILTERS
  //------------------------------
  if (state.languages) {
    document.querySelectorAll(".language-button").forEach((button) => {
      button.classList.toggle(
        "active",
        state.languages.includes(button.dataset.language),
      );
    });
  }

  //------------------------------
  // BACK BUTTON
  //------------------------------
  const backToCollectionsButton = document.getElementById(
    "backToCollectionsButton",
  );
  if (window.selectedCollectionId && backToCollectionsButton) {
    backToCollectionsButton.classList.remove("hidden");
    searchInput.classList.add("hidden");
    document.getElementById("sortRecentButton")?.classList.add("hidden");

    backToCollectionsButton.onclick = () => {
      window.location.href = "collections.html";
    };
  }

  //------------------------------
  // RENDER SCREEN
  //------------------------------
  renderFilms();
}

function renderFilms() {
  currentPage = "films";
  const grid = document.getElementById("filmsGrid");
  grid.innerHTML = "";
  const groupedFilms = new Map();
  for (const film of catalog.films) {
    const groupKey = film.tmdbId
      ? `tmdb:${film.tmdbId}`
      : `title:${film.titre}|${film.annee || ""}`;
    if (!groupedFilms.has(groupKey)) {
      groupedFilms.set(groupKey, {
        film,
        files: [],
        hasExactDuplicate: false,
      });
    }
    const group = groupedFilms.get(groupKey);
    if (film.fichier || film.nomFichier) {
      group.files.push(film);
    }
    if (film.doublonExact) {
      group.hasExactDuplicate = true;
    }
  }
  let films = [...groupedFilms.values()]
    .map((group) => {
      const hasVoVfFile = group.files.some((file) => {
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
      group.film.fileCount = group.files.length;
      group.film.groupFiles = group.files;
      group.film.hasExactDuplicate =
        group.hasExactDuplicate || (hasVoVfFile && group.files.length > 1);
      return group.film;
    })
    .filter((film) => {
      if (!window.selectedCollectionId) {
        if (currentAjouts === "Manquants") {
          return true;
        }
        return (
          (currentAjouts === "Nouveautés" ||
            currentAjouts === "À télécharger" ||
            currentAjouts === "À déplacer" ||
            currentAjouts === "Doublons" ||
            currentStudio !== "all" ||
            !film.collectionId ||
            !film.collectionNom) &&
          film.fileCount > 0
        );
      }
      return String(film.collectionId) === window.selectedCollectionId;
    })
    .filter((film) => {
      if (window.selectedCollectionId && film.fileCount === 0) {
        return true;
      }
      return (
        matchesAjouts(film) &&
        matchesGenre(film) &&
        matchesType(film) &&
        matchesStudio(film) &&
        matchesLanguage(film) &&
        matchesQuality(film)
      );
    })
    .filter(
      (film) =>
        Boolean(window.selectedCollectionId) ||
        matchesSearch(film.titreTmdb ? film.titreTmdb : film.titre),
    );
  if (window.selectedCollectionId) {
    films = films.sort((a, b) => {
      const anneeA = a.anneeTmdb || a.annee || 0;
      const anneeB = b.anneeTmdb || b.annee || 0;
      if (anneeA !== anneeB) {
        return anneeA - anneeB;
      }
      const titreA = a.titreTmdb || a.titre;
      const titreB = b.titreTmdb || b.titre;
      return titreA.localeCompare(titreB, "fr");
    });
  } else if (sortRecent) {
    films = films.sort(
      (a, b) =>
        new Date(b.dateAjout).getTime() - new Date(a.dateAjout).getTime(),
    );
  } else if (currentStudio !== "all") {
    films = films.sort((a, b) => {
      const anneeA = a.anneeTmdb || a.annee || 0;
      const anneeB = b.anneeTmdb || b.annee || 0;
      if (anneeA !== anneeB) {
        return anneeA - anneeB;
      }
      const titreA = a.titreTmdb || a.titre;
      const titreB = b.titreTmdb || b.titre;
      return titreA.localeCompare(titreB, "fr");
    });
  } else {
    films = films.sort((a, b) =>
      (a.titreTmdb || a.titre).localeCompare(b.titreTmdb || b.titre, "fr"),
    );
  }
  const collectionName = isCollectionContextActive()
    ? sessionStorage.getItem("selectedCollectionName")
    : null;
  if (collectionName) {
    setText("filmsCount", `${collectionName.replace(/\s*-\s*saga$/i, "")}`);
    const filmsCountLabel = `${films.length} film${films.length > 1 ? "s" : ""}`;
    const studioLabel =
      currentStudio === "Autres" ? "Autres studios" : `Studio ${currentStudio}`;
    setText(
      "filmsSubtitle",
      currentStudio !== "all"
        ? `${studioLabel} (${filmsCountLabel})`
        : filmsCountLabel,
    );
    const collection = (catalog.collections || []).find(
      (item) => String(item.collectionId) === window.selectedCollectionId,
    );
    const collectionInfoCard = document.getElementById("collectionInfoCard");

    if (collection && collectionInfoCard) {
      const imageContainer =
        collectionInfoCard.querySelector(".serie-info-image");
      let posterColumn = collectionInfoCard.querySelector(
        ".collection-poster-column",
      );
      if (!posterColumn) {
        posterColumn = document.createElement("div");
        posterColumn.className = "collection-poster-column";
        imageContainer.parentNode.insertBefore(posterColumn, imageContainer);
        posterColumn.appendChild(imageContainer);
      }

      imageContainer.innerHTML = "";
      imageContainer.classList.remove(
        "quality-none",
        "quality-full-range",
        "quality-low-high",
        "quality-low-medium",
        "quality-medium-high",
        "quality-low",
        "quality-medium",
        "quality-high",
        "language-check",
      );
      const collectionFiles = films.flatMap((film) => film.groupFiles || []);
      imageContainer.classList.add(...getFilmBorderClasses(collectionFiles));
      if (collection.collectionImage) {
        imageContainer.appendChild(
          createPosterContent(
            `https://image.tmdb.org/t/p/w500${collection.collectionImage}`,
            collection.collectionNom,
            collection.collectionId,
          ),
        );
        const tmdbBadge = document.createElement("button");
        tmdbBadge.className = "play-button";
        tmdbBadge.style.right = "6px";
        tmdbBadge.style.bottom = "6px";
        tmdbBadge.style.width = "32px";
        tmdbBadge.style.height = "32px";
        tmdbBadge.style.fontSize = "14px";
        tmdbBadge.innerHTML = "🔍";
        tmdbBadge.onclick = (event) => {
          event.stopPropagation();
          window.location.href = `https://www.themoviedb.org/collection/${collection.collectionId}`;
        };
        imageContainer.appendChild(tmdbBadge);
        imageContainer.style.cursor = "pointer";
        imageContainer.onclick = () => {
          window.location.href = `https://www.themoviedb.org/collection/${collection.collectionId}`;
        };
      }
      setText(
        "collectionInfoDescription",
        collection.collectionDescription || "",
      );
      const canDeleteCollection = films.every((film) => film.fileCount === 0);
      if (canDeleteCollection) {
        const deleteButton = document.createElement("button");
        deleteButton.type = "button";
        deleteButton.className = "collection-delete-button";
        deleteButton.textContent = "Supprimer";
        deleteButton.onclick = async (event) => {
          event.stopPropagation();
          if (!confirm("Êtes-vous sûr de vouloir supprimer la collection ?")) {
            return;
          }
          if (!mediaServerAvailable) {
            showToast("MediaServer indisponible", "error");
            return;
          }
          try {
            const response = await fetch(
              "http://localhost:9876/delete-collection",
              {
                method: "POST",
                headers: {
                  "Content-Type": "application/json",
                },
                body: JSON.stringify({
                  collectionId: collection.collectionId,
                }),
              },
            );
            if (!response.ok) {
              throw new Error(await response.text());
            }
            showToast("Collection supprimée");
            setTimeout(() => {
              window.location.href = "collections.html";
            }, 1000);
          } catch (error) {
            console.error(error);
            showToast(
              error.message || "Impossible de supprimer la collection",
              "error",
            );
          }
        };
        posterColumn.appendChild(deleteButton);
      }
      collectionInfoCard.classList.remove("hidden");
    }
  } else {
    setText("filmsCount", `${films.length} film${films.length > 1 ? "s" : ""}`);
    const subtitleLabel =
      currentStudio !== "all"
        ? currentStudio === "Autres"
          ? "Autres studios"
          : `Studio ${currentStudio}`
        : currentAjouts === "Nouveautés" ||
            currentAjouts === "À télécharger" ||
            currentAjouts === "Manquants"
          ? currentAjouts
          : "Hors collections";
    setText("filmsSubtitle", subtitleLabel);
  }
  for (const film of films) {
    grid.appendChild(createFilmCard(film));
  }
  const savedScrollY = Number(sessionStorage.getItem("filmsScrollY") || "0");
  if (savedScrollY > 0) {
    sessionStorage.removeItem("filmsScrollY");
    requestAnimationFrame(() => {
      window.scrollTo({ top: savedScrollY, behavior: "instant" });
    });
  }
  updateResumeButtons();
}

function matchesAjouts(film) {
  if (currentAjouts === "all") {
    return true;
  }
  if (currentAjouts === "Nouveautés") {
    return isFilmNouveaute(film);
  }
  if (currentAjouts === "Doublons") {
    return (
      Boolean(film.hasExactDuplicate) ||
      film.fileCount >= FILTER_DOUBLONS_NB_FICHIERS
    );
  }
  if (currentAjouts === "À déplacer") {
    return film.groupFiles.some((file) => {
      const normalizedPath = filmNormalization.getNormalizedFilmPath(file);
      return (
        file.fichier.replaceAll("\\", "/") !==
        normalizedPath?.replaceAll("\\", "/")
      );
    });
  }
  if (currentAjouts === "À télécharger") {
    const downloadIds = Array.isArray(catalog?.telechargements)
      ? catalog.telechargements
      : [];
    return Boolean(film.tmdbId) && downloadIds.includes(Number(film.tmdbId));
  }
  if (currentAjouts === "Manquants") {
    const currentYear = new Date().getFullYear();
    const isFutureFilm =
      film.anneeTmdb !== null &&
      film.anneeTmdb !== undefined &&
      Number(film.anneeTmdb) >= currentYear;
    return film.fileCount === 0 && !film.ignoreInCollection && !isFutureFilm;
  }
  return false;
}

function createFilmCard(film) {
  const card = document.createElement("article");
  card.className = "media-card";
  const posterZone = document.createElement("div");
  posterZone.className = "poster-zone";

  let hasMissingOriginalTitle = false;
  const filesToCheck =
    film.groupFiles && film.groupFiles.length > 0 ? film.groupFiles : [film];
  for (const file of filesToCheck) {
    if (!file.titreOriginal || file.titreOriginal.trim() === "") {
      hasMissingOriginalTitle = true;
    }
  }

  posterZone.classList.add(...getFilmBorderClasses(filesToCheck));

  posterZone.onclick = () => {
    if (film.fileCount === 0) {
      showFilmSearchModal(film);
      return;
    }
    if (film.titreTmdb) {
      sessionStorage.setItem("filmsScrollY", String(window.scrollY));
      window.location.href = `film-detail.html?tmdbId=${film.tmdbId}`;
      return;
    }
    if (!mediaServerAvailable) {
      showToast("Film à venir");
      return;
    }
    showTmdbFilmSearch(film);
  };
  posterZone.appendChild(createPosterContent(film.image, film.titre, film.id));
  if (film.fileCount === 0 || film.fileCount > 1) {
    const badge = document.createElement("button");
    badge.className =
      film.fileCount === 0
        ? film.ignoreInCollection
          ? "play-button film-ignore-in-collection"
          : "play-button film-missing-in-collection"
        : currentAjouts === "Doublons"
          ? "play-button duplicate-badge"
          : "play-button";
    badge.textContent =
      film.fileCount === 0
        ? film.ignoreInCollection
          ? "⊘"
          : ""
        : film.fileCount;
    if (film.fileCount === 0) {
      badge.title = film.ignoreInCollection
        ? "Réintégrer ce film dans le calcul de la collection"
        : "Ignorer ce film dans le calcul de la collection";
      badge.onclick = async (event) => {
        event.preventDefault();
        event.stopPropagation();
        if (!mediaServerAvailable) {
          showToast("MediaServer indisponible");
          return;
        }
        const ignoreInCollection = !Boolean(film.ignoreInCollection);
        try {
          const response = await fetch(
            "http://localhost:9876/set-film-ignore-in-collection",
            {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
              },
              body: JSON.stringify({
                tmdbId: film.tmdbId,
                ignoreInCollection,
              }),
            },
          );
          if (!response.ok) {
            throw new Error(await response.text());
          }
          film.ignoreInCollection = ignoreInCollection;
          const savedScrollY = window.scrollY;
          if (typeof updateStats === "function") {
            updateStats();
          }
          badge.className = ignoreInCollection
            ? "play-button film-ignore-in-collection"
            : "play-button film-missing-in-collection";
          badge.textContent = ignoreInCollection ? "⊘" : "";
          badge.title = ignoreInCollection
            ? "Réintégrer ce film dans le calcul de la collection"
            : "Ignorer ce film dans le calcul de la collection";
          setTimeout(() => {
            window.scrollTo(0, savedScrollY);
          }, 0);
        } catch (error) {
          console.error(error);
          showToast("Impossible d’enregistrer le film ignoré");
        }
      };
    }
    posterZone.appendChild(badge);
  }
  card.appendChild(posterZone);
  return card;
}

async function loadFilmSearchConfig() {
  try {
    const response = await fetch("config/searchConfig.json");
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    const config = await response.json();
    filmSearchSites = Array.isArray(config.sites) ? config.sites : [];
  } catch (error) {
    console.error("Erreur de chargement de searchConfig.json :", error);
    filmSearchSites = [];
  }
}
function showFilmSearchModal(film) {
  const frenchTitle = film.titreTmdb || film.titre || "";
  const originalTitle = film.titreOriginal || frenchTitle;
  const year = film.anneeTmdb || film.annee || "";
  const originalTitleButton = document.getElementById(
    "filmSearchOriginalTitle",
  );
  const frenchTitleButton = document.getElementById("filmSearchFrenchTitle");
  const yearButton = document.getElementById("filmSearchYear");
  const buttonsContainer = document.getElementById("filmSearchButtons");
  const sameTitle =
    originalTitle.localeCompare(frenchTitle, "fr", {
      sensitivity: "base",
    }) === 0;
  const savedTitle = localStorage.getItem("filmSearchTitle") || "original";
  const savedYear = localStorage.getItem("filmSearchYear") !== "false";
  originalTitleButton.textContent = originalTitle;
  originalTitleButton.dataset.title = originalTitle;
  originalTitleButton.classList.toggle(
    "active",
    savedTitle === "original" || sameTitle,
  );
  frenchTitleButton.textContent = frenchTitle;
  frenchTitleButton.dataset.title = frenchTitle;
  frenchTitleButton.classList.toggle(
    "active",
    savedTitle === "french" && !sameTitle,
  );
  frenchTitleButton.style.display = sameTitle ? "none" : "";
  const hasValidYear = year && String(year) !== "2100";
  yearButton.textContent = hasValidYear ? year : "";
  yearButton.dataset.year = hasValidYear ? year : "";
  yearButton.classList.toggle("active", Boolean(hasValidYear) && savedYear);
  yearButton.style.display = hasValidYear ? "" : "none";
  originalTitleButton.onclick = () => {
    originalTitleButton.classList.add("active");
    frenchTitleButton.classList.remove("active");
    localStorage.setItem("filmSearchTitle", "original");
  };
  frenchTitleButton.onclick = () => {
    frenchTitleButton.classList.add("active");
    originalTitleButton.classList.remove("active");
    localStorage.setItem("filmSearchTitle", "french");
  };
  yearButton.onclick = () => {
    yearButton.classList.toggle("active");
    localStorage.setItem(
      "filmSearchYear",
      yearButton.classList.contains("active"),
    );
  };
  renderFilmSearchButtons(buttonsContainer);
  document.getElementById("filmSearchModal").classList.remove("hidden");
}
function renderFilmSearchButtons(container) {
  container.innerHTML = "";
  for (const site of filmSearchSites) {
    const button = document.createElement("button");
    button.className = "tmdb-search-token active";
    button.textContent = site.nom;
    button.onclick = () => {
      showToast("Recherche en cours", "success", "55%");
      const activeTitleButton = document.querySelector(
        "#filmSearchTitleButtons button[data-title].active",
      );
      const yearButton = document.getElementById("filmSearchYear");
      const title = activeTitleButton?.dataset.title || "";
      const year =
        yearButton.classList.contains("active") && yearButton.dataset.year
          ? yearButton.dataset.year
          : "";
      const searchText = `${title} ${year}`.trim();
      const separator = site.separateur || "%20";
      const cleanSearchText = searchText
        .replace(/[-:;,.'"!?/\\()\[\]{}]/g, " ")
        .replace(/\s+/g, " ")
        .trim();
      const encodedSearchText = encodeURIComponent(cleanSearchText).replaceAll(
        "%20",
        separator,
      );
      // window.open(`${site.url}${encodedSearchText}`, "_blank", "noopener");
      sessionStorage.setItem("reopenFilmSearchModal", "1");
      window.location.href = `${site.url}${encodedSearchText}`;
      closeFilmSearchModal();
    };
    container.appendChild(button);
  }
}
function closeFilmSearchModal() {
  document.getElementById("filmSearchModal").classList.add("hidden");
}
document
  .getElementById("filmSearchModal")
  .addEventListener("click", (event) => {
    if (event.target === event.currentTarget) {
      closeFilmSearchModal();
    }
  });

window.addEventListener("pageshow", (event) => {
  if (event.persisted) {
    window.location.reload();
  }
});
