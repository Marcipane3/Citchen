// i18n.js — Texte der Oberfläche, Englisch (#198). t(key, params) löst Punkt-Pfade auf; fehlt ein Key, kommt der Key
// selbst zurück (ein Test prüft, dass es jeden benutzten Key gibt). Dazu die englischen Anzeigenamen der fest
// deutsch gespeicherten Werte (Kategorie, Küche, Saison, Schwierigkeit, Monate, Wochentage).
// WICHTIG: in Werten niemals ein gerades " verwenden (außer escaped \"), Anführungen immer curly: “ … ”.

const LANG_KEY = "kochv2_lang"; // bis v3.0-a1: gewählte Sprache

/** Beim Start: die früher gewählte Sprache vergessen (#192). true = es gab eine, die App lief hier also schon. */
export function forgetStoredLang() {
  try {
    const had = localStorage.getItem(LANG_KEY) !== null;
    localStorage.removeItem(LANG_KEY);
    return had;
  } catch (e) { return false; } // privater Modus
}

/** Schreibweise von Zahl und Uhrzeit in der App: 1,234.5 und 18:30 */
export const LOCALE = "en-GB";

/** Datum zum Lesen: „22 Dec“, mit Jahr „22 Dec 2026“ — nie nur Ziffern (22/12 ↔ 12/22). */
export function shortDate(d, year = false) {
  return new Date(d).toLocaleDateString(LOCALE, { day: "numeric", month: "short", ...(year ? { year: "numeric" } : {}) });
}

/** t("nav.cookbook") · t("cookbook.count", {n:5}) */
export function t(key, params) {
  let val = key.split(".").reduce((o, k) => (o == null ? undefined : o[k]), DICT);
  if (val === undefined) return key;
  if (params) for (const [k, v] of Object.entries(params)) val = val.replaceAll(`{${k}}`, v);
  return val;
}

/** Plural-Helfer: tn("cookbook.count", n) → wählt _one/_other. */
export function tn(baseKey, n, params = {}) {
  const suffix = n === 1 ? "_one" : "_other";
  return t(baseKey + suffix, { n, ...params });
}

/* Gespeichert bleibt immer der deutsche Wert (Schema, Filter, alte Dateien); hier kommt nur das Label her.
   Unbekanntes wird gezeigt, wie es geschrieben wurde. */
const label = (names) => (stored) => (Object.hasOwn(names, stored ?? "") ? names[stored] : stored);
export const tCat = (stored) => label(CATEGORY_EN)(stored);
export const tCuisine = (stored) => label(CUISINE_EN)(stored);
export const tSeason = (stored) => label(SEASON_EN)(stored);
export const tDifficulty = (stored) => label(DIFFICULTY_EN)(stored);
/** Tages-Kürzel des Wochenplans (Mo…So). */
export const tDay = (stored) => label(DAY_EN)(stored);

/**
 * Eingabe oder KI-Antwort → gespeicherter Wert: „Italian“ wird "Italienisch", damit Filter und Wochenplan nicht
 * zwei Küchen daraus machen. Unbekanntes („Korean“) bleibt, wie es geschrieben wurde.
 */
function storedValue(names, text) {
  const v = String(text ?? "").trim(), low = v.toLowerCase();
  const hit = Object.entries(names).find(([de, en]) => de.toLowerCase() === low || en.toLowerCase() === low);
  return hit ? hit[0] : v;
}
export const canonicalCuisine = (text) => storedValue(CUISINE_EN, text);
export const canonicalSeason = (text) => storedValue(SEASON_EN, /^\s*fall\s*$/i.test(text) ? "Autumn" : text);
export const canonicalDifficulty = (text) => storedValue(DIFFICULTY_EN, text);
export const canonicalCategory = (text) => storedValue(CATEGORY_EN, text);

/** „Zuletzt gekocht“ steht als deutscher Monat im Rezept ("Mai 2026") → "May 2026". Nicht lesbar → unverändert. */
export function tLastCooked(v) {
  if (!v) return v;
  const i = DE_MONTHS.findIndex((m) => v.includes(m));
  return i < 0 ? v : v.replace(DE_MONTHS[i], EN_MONTHS[i]);
}

/* ============================================================
   Texte
   ============================================================ */
export const DICT = {
  export: { copied: "Markdown copied to clipboard!", copyFail: "Clipboard not available: {msg}" },
  importFile: { title: "Import", imported: "{n} imported", skipped: "{n} skipped", renamed: "{n} got a new id", invalid: "Nothing imported. The file is invalid or has no valid recipes.", readFail: "Could not read file: {msg}", saveFail: "Saving failed, nothing imported: {msg}", problem: { empty: "The file contains no recipes.", notText: "The file is not text.", tooLarge: "The file is larger than 2 MB.", notJson: "The file is not valid JSON.", notObject: "The file does not contain an object.", noVersion: "“version” is missing or not a number.", noRecipes: "“recipes” is missing or not an array.", newerFormat: "The file comes from a newer app version (format {version}).", recipeInvalid: "Recipe {n} “{name}”: invalid fields: {fields}", recipeInvalidNoName: "Recipe {n}: invalid fields: {fields}", recipeNotObject: "Recipe {n}: not a valid recipe", imageRemoved: "Recipe {n} “{name}”: image address removed (https only)" } },
  common: {
    save: "Save", saving: "Saving…", cancel: "Cancel", delete: "Delete",
    edit: "Edit", close: "Close", back: "Back",
    search: "Search…", menu: "Menu", home: "Home", done: "Done",
    remove: "Remove", saved: "✓ Saved!", ok: "OK", continue: "Continue", discard: "Discard", reset: "Reset", disconnect: "Disconnect", turnOff: "Turn off",
  },
  // Nur für Screenreader: Namen für Knöpfe, die ein Symbol zeigen oder in jeder Zeile gleich heißen.
  a11y: {
    remove: "Remove {name}", edit: "Edit {name}", favorite: "Favorite: {name}",
    less: "Less {name}, now {n}", more: "More {name}, now {n}", onList: "{name}, on the list: {n}",
    addStock: "Add to stock", addFridge: "Add to fridge list", fridgeItem: "Item", fridgeQty: "Amount or note", inFridge: "{name}, in your fridge list", usedUp: "{name} used up",
    rating: "Rating: {n} of 5 stars", notRated: "Not rated yet", stars_one: "{n} star", stars_other: "{n} stars", photo: "Your photo of this dish", removePhoto: "Remove photo",
    step: "Step {n}", removeStep: "Remove step {n}",
    fewer: "Fewer servings, now {v}", moreServings: "More servings, now {v}", prevStep: "Previous step", nextStep: "Next step",
    timerStart: "Start timer for step {a}", timerStartMin: "Start timer for step {a}, {m} min", timerStop: "Stop timer for step {a}, about {m} min left", timerDone: "Timer for step {a} is done. Turn off", timerFired: "Timer for step {a} is done.",
    askAi: "Your question to the assistant", send: "Send", answerReady: "The answer is ready.", answerFailed: "No answer. The reason is in the chat.",
    recipeUrl: "Link to the recipe page", bulkText: "Recipes as text, or a wish for AI ideas",
  },
  nav: {
    cookbook: "Recipes",
    capture: "Capture recipe (photo/URL)",
    lager: "Stock", longevity: "Longevity Kitchen", feedback: "Send feedback", settings: "Settings", export: "Export recipes as Markdown", exportFile: "Whole cookbook as import file", importFile: "Import recipes from file",
    driveConnect: "Connect Google Drive", driveConnected: "Google Drive connected",
    driveSyncActive: "✓ Sync active",
  },
  tab: {
    aria: "Main sections", cookbook: "Recipes", lager: "Stock", shopping: "Shopping", planner: "Plan", assistant: "AI", badgeAria: "{n} open",
  },
  cookbook: {
    title: "My Cookbook", count_one: "{n} recipe", count_other: "{n} recipes",
    searchPlaceholder: "Name, ingredient, tip…",
    emptyFav: "No favorites yet.<br>Open a recipe and tap ♥.",
    emptyNone: "No recipes found.<br>Adjust filters or add one with +.",
    newRecipe: "New recipe",
    now: { title: "What can I cook now?", all: "✓ You have everything", missing: "Missing: {items}", none: "Nothing fits what you have at home yet." },
    filter: "Filter", moreFilters: "More filters", cuisineLabel: "Cuisine", seasonLabel: "Season",
    filterAnd: "AND", filterOr: "OR",
    sortLabel: "Sort",
    sort: { newest: "Newest first", lastCooked: "Recently cooked", mostCooked: "Most cooked", fav: "♥ first", az: "A–Z" },
    filterModeHint: "AND = all filters · OR = any of them",
    clearFilters: "Reset filters",
    matchCount_one: "{n} match", matchCount_other: "{n} matches",
  },
  chip: {
    all: "All", fav: "♥ Favorites", alltag: "⚡ Everyday", besonders: "✨ Special",
    mealprep: "🍱 Meal prep", totry: "🆕 To try", quick: "⏱ ≤ 30 min",
    t15: "⏱ ≤ 15 min", t60: "⏱ ≤ 60 min",
    protein: "💪 ≥ 25 g protein", light: "🪶 < 500 kcal", lowcarb: "🥑 ≤ 20 g carbs",
  },
  badge: { alltag: "⚡ Everyday", besonders: "✨ Special", mealprep: "🍱 Meal prep", totry: "🆕 To try" },
  detail: {
    changeWithAssistant: "✨ Change with assistant",
    favoriteTitle: "Favorite",
    ingredients: "Ingredients", steps: "Method", tips: "Tips",
    toShopping: "🛒 Ingredients to shopping list", cookMode: "👨‍🍳 Cooking mode",
    cookedToday: "✓ Cooked today", cookedDone: "✓ Logged!",
    share: "↗ Share", shareCopied: "✓ Copied", shareFail: "Sharing failed: {msg}",
    addPhoto: "📷 Take or upload a photo",
    photoFail: "Photo failed: {msg}",
    noteTitle: "💬 Note for Claude",
    notePlaceholder: "What was missing or how was it? e.g. “needs more spice”, “took 10 min longer” …",
    noteSave: "Save note",
    noteHint: "On the next Claude run your recipe is adjusted from this note and the note is then cleared.",
    backToList: "← Back to overview", lastCooked: "Last cooked: {v}",
    timesCooked: "cooked {n}×", servings: "🍽 {v}",
    nut: { protein: "protein", carbs: "carbs", fat: "fat", perServing: "per serving", perPiece: "per piece", and: "and", share: { kcal: "{n}% of your calories", protein: "{n}% of your protein" }, shareServing: "🎯 One serving covers {v} for the day", sharePiece: "🎯 One piece covers {v} for the day" },
    confirmDelete: "Really delete this recipe?", confirmPhotoDelete: "Delete photo?",
    photoNeedsLogin: "For your own photos please sign in with Google first (photos are stored in your Drive).",
    inStockSkipped: " ({n} already in stock skipped)",
    nothingToAdd: "No ingredients to add.",
    allInStock: "All in stock already — nothing to buy.",
    tippTopping: "🧀 Topping", tippVariation: "🔄 Variation", tippUpgrade: "✨ Everyday upgrade", tippTechnik: "🧑‍🍳 Technique",
  },
  sync: { confirmDrop: "{n} of {total} recipes are missing on Google Drive. Is the file damaged? OK = apply the deletions · Cancel = keep your local recipes." },
  form: {
    apply: "Apply",
    photoNote: "The AI reads the photo and fills in the recipe. Or type it in below.", draftGone: "This recipe was already saved or discarded in another Citchen window. Save it here anyway?", photoLeave: "Continue with the photo? What you typed here is lost.",
    newRecipe: "New recipe", editRecipe: "Edit recipe", reviewDraft: "Review recipe draft",
    similar: "Already in your cookbook: “{name}”",
    name: "Name", namePlaceholder: "e.g. Lentil soup", category: "Category",
    time: "Time", servings: "Servings", effort: "Effort", difficulty: "Difficulty",
    cuisine: "Cuisine", cuisinePlaceholder: "e.g. Italian", season: "Season", seasonPlaceholder: "optional",
    mealprep: "🍱 Meal prep (keeps ~4 days)", totry: "🆕 To try (never cooked)",
    imageUrl: "Image URL (optional)", ingredients: "Ingredients", steps: "Method",
    tips: "Tips (optional)", tipsPlaceholder: "Convention: Topping: … Swap: … Everyday upgrade: …",
    ingAmount: "Amount", ingUnit: "Unit", ingNoUnit: "none", ingName: "Ingredient", ingFree: "Free text", ingStructured: "Fields", ingPlaceholder: "e.g. 2 eggs", stepPlaceholder: "Describe step…", addRow: "+ Add row",
    nameMissing: "Name missing", saveFailed: "Save failed: {e}",
    effortNone: "—", effortAlltag: "⚡ Everyday", effortBesonders: "✨ Special",
  },
  cooking: {
    title: "Cooking mode", overview: "Overview", pager: "Step by step",
    portions: "Servings", portion_one: "{n} serving", portion_other: "{n} servings",
    amountsAdjusted: "Amounts adjusted", ingredients: "Ingredients", tips: "Tips", steps: "Method",
    step: "Step {a} / {b}", check: "Check off", checked: "✓ done", finish: "Done — back",
    screenOn: "📱 Screen stays on. Progress is remembered.",
    screenMayTurnOff: "📱 Your phone isn’t letting the screen stay on right now (battery saver can cause this). Progress is remembered.", reset: "reset",
    resetConfirm: "Reset checked-off progress?", timerTitle: "Timer", timerPrompt: "How many minutes?", timerStart: "⏱ Start",
    timerDone: "✓ done!", countdown: "⏱ Countdown", countdownMin: "{m} min",
    chipJump: "Jump to step {a}",
  },
  shopping: {
    title: "Shopping list", searchPlaceholder: "Search items…", customPlaceholder: "Add your own…",
    addBtn: "+ Add", myList: "My list", clearDone: "Remove done",
    clearAll: "Clear all", cleared: "List cleared.", undo: "Undo",
    origin: { recipe: "from {name}", recipes: "from {n} recipes", plan: "Meal plan", other: "from another device" },
    snack: { added: "“{name}” added", bumped: "+1 → {label}", removed: "“{name}” removed", clearedDone_one: "{n} done item removed", clearedDone_other: "{n} done items removed", stocked_one: "{n} item moved to your fridge list", stocked_other: "{n} items moved to your fridge list", undone: "Undone." },
    toStock_one: "🧊 Move {n} fresh item to stock", toStock_other: "🧊 Move {n} fresh items to stock", toStockFailed: "Could not save to stock. Your list is unchanged.",
    news: { title: "New since your last visit", dismiss: "Dismiss", more: "… and {n} more" },
    addedSheet: { title: "On the shopping list", summary: "{n} items — {m} added to existing ones", new: "new", merged: "added up", toList: "🛒 Go to list", undone: "Undone — the list is as before." },
    sortAisle: "🛒 Aisle", sortAlpha: "🔤 A–Z",
    empty: "empty", open: "{n} open", openDone: "{n} open · {d} done",
    emptyList: "List is empty.<br>Tap items below, add your own above —<br>or generate from the <a href=\"#/planner\">meal plan</a>.",
    addHeading: "Add", results: "Search results", nothingFound: "Nothing found.<br>Use “Add your own” above.",
    share: "📤 Share", shareTitle: "🛒 Shopping list", copied: "✓ Copied",
    refresh: "Refresh shopping list",
    linkPartner: "👥 Choose shared list", unlinkPartner: "Disconnect",
    partnerBtn: "👥 Share with partner",
    connectGoogle: "☁️ Connect Google",
    loginFailed: "Google sign-in failed.",
    syncLocalTitle: "Only on this device",
    syncDriveTitle: "In your Google Drive",
    syncSharedTitle: "Shared list",
    syncDone: "Updated at {time}",
    partnerTitle: "Share the list with your partner",
    linkedNote: "You are connected to a shared list. New items from both sides appear after “🔄” (or when you open the list).",
    stepShareTitle: "1 · Share your list",
    stepShareBody: "Open your shopping list in Google Drive, tap “Share” there and add your partner’s email address as <strong>Editor</strong>.",
    openInDrive: "📂 Open list in Google Drive",
    noFileYet: "Your list isn’t in Drive yet — tap 🔄 first.",
    stepLinkTitle: "2 · On your partner’s device",
    stepLinkBody: "Your partner opens the app, signs in with their Google account, taps the button below and picks <strong>einkaufsliste.json</strong> under “Shared with me”. Their items are merged into the shared list.",
    pickerOpening: "Opening Google Drive …",
    pickWrongFile: "“{name}” is not a shopping list — please pick einkaufsliste.json.",
    linkFailed: "Connecting failed — did your partner really share the file with you?",
    pickerFailed: "Couldn’t open the Google file picker (offline or not set up).",
    unlinkConfirm: "Disconnect from the shared list? Your current items stay on this device.",
    syncState: { local: "Sign in to back up and share the list.", syncing: "Syncing …", offline: "Offline — changes will sync later.", auth: "Sign-in expired — please reconnect.", notFound: "Shared list not reachable — access removed?", error: "Sync failed — tap 🔄 to retry.", rejected: "The list file on Drive has an unknown format — local list kept, nothing overwritten." },
    friends: { btn: "🔗 Friends link", btnOn: "🔗 Friends link · on", title: "Friends can add items", intro: "With a link, friends see your open items and can add things — no app and no Google account needed. Their suggestions land on your list automatically (and on your partner’s) as soon as you open the app.", privacy: "For this, your open items, your name and your friends’ suggestions are stored on a server (Supabase, EU). Anyone with the link can see the list. Turning it off deletes everything there.", nameLabel: "Your name (shown to friends)", namePh: "e.g. Marcel", enable: "🔗 Create link", saveName: "Save name", nameSaved: "✓ Saved", linkLabel: "Your link", share: "📤 Share link", copied: "✓ Link copied", shareText: "Add to my shopping list 🛒", rotate: "🔄 Create new link", rotateConfirm: "Create a new link? The old link will stop working.", disable: "Turn off friends link", disableConfirm: "Turn off the friends link? The link stops working and your list is deleted from the server. Your list here stays.", failed: "That didn’t work — are you online?", busy: "Too many friend links are being created right now — please try again in an hour.", fromName: "from {name}", fromAnon: "from friends", state: { off: "", idle: "Friends can add items via your link.", syncing: "Fetching suggestions …", offline: "Offline — suggestions arrive once you’re online.", gone: "This friends link no longer exists — turn it off and create a new one.", error: "Friends link not reachable right now." } },
  },
  planner: {
    title: "Meal plan", subtitle: "Dinners, planned deterministically",
    newWeek: "♻ New week", makeShopping: "🛒 Create shopping list", aiWish: "✨ AI tweak",
    leftovers: "🍱 Leftover days", noPlan: "No meal plan yet.<br>Tap “♻ New week” for a suggested week, or swipe through dishes and pick your own.",
    noRecipe: "— no recipe —", leftoverOf: "🍱 Leftovers of {d}",
    lock: "Lock day", unlock: "Unlock", reroll: "Reroll", pick: "Pick from cookbook",
    cooked: "🍳 Cooked", cookedDone: "✓ Cooked", cookedFailed: "Couldn’t mark it as cooked: {e}",
    weekKcal: "this week · {v} per dinner", weekGoal: "🎯 On average, a dinner covers {v} for the day",
    weekNote: "One serving of each dinner.", weekPartial: "One serving of each dinner. Counts {n} of {m} dinners, the others have too few details.",
    pickFor: "Pick a recipe for {d}", needPlan: "Generate a meal plan first.",
    aiWishTitle: "Adjust the plan", aiWishLabel: "What should change?", aiWishPlaceholder: "e.g. something lighter on weekdays",
    aiWishEx1: "Lighter", aiWishEx2: "More Middle Eastern", aiWishEx3: "Use my chickpeas",
    aiWishLocked: "Days you locked stay as they are.", aiWishGo: "✨ Adjust",
    aiThinking: "✨ Thinking…", aiBad: "The AI response wasn't usable — plan unchanged.",
    aiFailed: "AI tweak failed: {e}",
  },
  ideas: {
    open: "🃏 Swipe through dishes", title: "What do you feel like?", filters: "Filter dishes", cards: "Suggested dishes",
    all: "All", home: "✓ All at home", quick: "⏱ ≤ 30 min",
    group: { legumes: "🫘 Legumes", fish: "🐟 Fish", eggs: "🥚 Eggs", cheese: "🧀 Cheese", meat: "🍗 Meat", vegetables: "🥦 Veg & grains" },
    uses: "Uses up: {items}", missing: "To buy: {items}", more: "+{n} more", have: "✓ You have everything",
    fav: "♥ One of your favourites", totry: "🆕 You haven’t tried this yet",
    full: "Full recipe", cook: "👨‍🍳 Cook now", week: "🗓 This week",
    pos: "{n} of {m}", next: "Show {n} others", again: "Start again from the top", none: "No dishes fit this filter.",
    planned: "✓ {d}", plannedSay: "{name} is planned for {d}.", plannedInstead: "{name} is planned for {d}, instead of {old}.",
    weekFull: "Every day left this week is taken. Start next week’s plan with this dish? It replaces the current plan.", nextWeek: "Start next week",
    noRoom: "Every day in the meal plan is taken. Unlock a day there first.",
    failed: "Couldn’t add it to the plan: {e}",
  },
  assistant: {
    title: "AI assistant", premiumSub: "Premium — your own API key",
    lockedTitle: "AI is not unlocked yet",
    lockedBody: "The assistant uses your <strong>own Anthropic API key</strong> (BYOK). It stays only on this device and is sent only directly to the Anthropic API — never to Drive, never to third parties.<br><br>Everything else — cookbook, cooking mode, meal plan, shopping list — works completely without a key.",
    goSettings: "⚙️ Add your key in Settings",
    toolSuggest: "🍽 What should I cook?", toolFromStock: "🥕 Cook from stock", toolLeftover: "🧺 Use leftovers", toolGenerate: "✨ Invent a recipe",
    offlineTitle: "You’re offline", offlineBody: "The AI assistant needs an internet connection. Your cookbook, cooking mode, meal plan and shopping list keep working offline.", retry: "🔄 Try again",
    inputPlaceholder: "Ask me anything — e.g. “quick dinner with feta”",
    recipeCounts: "{i} ingredients · {s} steps", withTips: "with tips",
    empty: "Pick a tool above or just ask.<br>Set difficulty, time and more under “Options”.<br>Recipes go straight into the cookbook.",
    options: "🎚️ Options", optionsNone: "Difficulty, time, servings …", optionsClear: "Clear all options",
    optGroup: { difficulty: "Difficulty", time: "Time", servings: "Servings", meal: "Kind of dish", diet: "Diet", extras: "Also" },
    opt: {
      difficulty: { easy: "Easy", medium: "Medium", challenging: "Challenging" },
      time: { 20: "Up to 20 min", 40: "Up to 40 min", 60: "Up to 60 min", any: "Time doesn’t matter" },
      servings: { 1: "1 serving", 2: "2 servings", 4: "4 servings", 6: "6 servings" },
      meal: { breakfast: "Breakfast", main: "Main dish", side: "Side or starter", sweet: "Dessert or cake" },
      diet: { vegetarian: "Vegetarian", vegan: "Vegan", fish: "With fish", meat: "With meat" },
      extras: { onePot: "One pot", fewIngredients: "Few ingredients", mealPrep: "Meal prep", kids: "Good for kids" },
    },
    optMissIntro: "⚠️ Not quite what you picked: {list}.",
    optMiss: { time: "takes {v} min", difficulty: "difficulty is “{v}”", servings: "makes {v} servings" },
    thinking: "🤔 Thinking…", newIdea: "🆕 new idea", openInCookbook: "📖 Open in cookbook",
    elaborate: "✨ Flesh out recipe", saveToCookbook: "💾 Save to cookbook", lookFirst: "👀 Look first",
    ask: {
      leftover: { title: "Use leftovers", label: "Which ingredients do you have left?", placeholder: "e.g. ½ zucchini, feta, 200g chickpeas", go: "🧺 Find dishes" },
      generate: { title: "Invent a recipe", label: "What should it be?", placeholder: "e.g. bazaar bowl with pomegranate", go: "✨ Invent" },
      options: "With your options: {list}",
    },
 previewTitle: "{cat} · preview",
    schemaFail: "Sorry, the recipe wasn't schema-valid ({errors}). Rephrase your request — I'll try again.",
    changePlaceholder: "What should change? e.g. “make it vegan”", attached: "Attached: “{name}”",
    changeThis: "✨ Change “{name}” with assistant", applyChange: "✅ Apply change", changeApplied: "✓ Applied", changeStale: "The recipe has changed in the meantime — please ask for the change again.",
    updateNoChange: "The suggestion changes nothing in the recipe — it stays as it is.", updateOrder: "Order changed",
    deleteRefused: { notUser: "The assistant only deletes recipes you created yourself. You can delete base recipes in the recipe itself.", unknown: "That recipe doesn’t exist (any more) — nothing was deleted.", invalid: "That was not a valid delete request — nothing was deleted.", forkedBase: "This is your version of a base recipe. The assistant doesn’t delete it, so the recipe stays in your cookbook." }, deleteRecipe: "Delete recipe", deleted: "✓ Deleted",
    field: { prepTime: "Prep (min)", cookTime: "Cook time (min)", totalTime: "Total time (min)", tags: "Tags", mealPrep: "Meal prep", toTry: "To try" },
  },
  capture: {
    photos: {
      camera: "📷 Take photo", gallery: "🖼️ From gallery", clear: "Remove photos",
      resumeHeading: "✍️ Not saved yet", resumeBody: "You were still working on this when the app closed.", resumeUntitled: "Recipe without a name", resume: "Continue", resumeDiscard: "Discard “{name}”",
      shareFailed: "The shared photo didn’t arrive. Please choose it here from your gallery.",
      bookLabel: "From a cookbook? Title (optional)",
      bookPh: "e.g. Ottolenghi – Simple",
      bookNote: "With a title, the AI keeps ingredients and amounts exact, writes the steps briefly in its own words, and notes the book and page. Search for the book title to find them again. For your own kitchen only, not for publishing.",
      joinNote: "{n} photos. Does a recipe run over several pages? Tap the later page to join it to the one before.",
      joinAria: "Join photo {n} to the photo before it",
      run: "Read {n} photos (≈ US${usd})",
      progress: "Reading {i} of {n}…",
      stop: "Stop",
      stopping: "Stopping after this photo…",
      doneN: "✓ Read {n} recipe(s). Check and save them below.",
      leftN: "{n} photo(s) not read. They stay selected, so you can try again.",
      loading: "Loading photos… {i} / {n}",
      max: "At most {n} photos at a time. The rest were left out.",
      notStored: "The recipes below could not be stored, probably because this phone is full. They are only on this screen: free up some space, then save them. Until then the photos are kept and no more are read.",
      keepOpen: "Keep the app open. Finished recipes are kept even if you stop halfway.",
      discard: "Discard the rest",
      discardConfirm: "Discard the drafts you have not saved?",
    },
    title: "Capture recipe", subtitle: "Photo or URL → cookbook",
    howHeading: "How it works",
    howBody: "The AI reads photos (cookbook pages, screenshots) or a link and turns them into a recipe. <strong>You check everything before saving</strong>.",
    photoHeading: "📷 Photo", urlHeading: "🔗 URL", urlPlaceholder: "https://… (recipe page)",
    analyze: "Analyze", urlAnalyze: "Analyze URL", manualHeading: "✍️ Or just manually",
    manualBody: "The review form works any time, without analysis.", manualBtn: "Enter recipe manually",
    analyzing: "Analyzing… (may take a few seconds)",
    reading: "Reading the recipe…", building: "Building the recipe…",
    bulkHeading: "📋 Several at once", bulkBody: "Paste several recipes as text — or ask the AI to give you several ideas at once. Everything is reviewed before saving.",
    bulkPlaceholder: "Paste recipes here … or type a wish for “AI ideas” (e.g. “quick vegetarian pasta dishes”).",
    bulkFromText: "Read from text", bulkGenerate: "✨ AI ideas",
    bulkReview: "{n} recipe(s) detected — select and save:", bulkEdit: "Edit",
    bulkSave: "Save selected", bulkNeedsText: "Please paste some text first (or use “AI ideas”).",
    bulkNonePicked: "Nothing selected.", bulkSaved: "✓ Saved {n} recipe(s).",
    lockedNote: "🔒 needs your API key", keyOk: "🔑 API key present", offlineNote: "Offline — AI capture (photo/URL) needs internet. The manual path always works.",
    enterUrl: "Please enter a URL first.", parseFailed: "Analysis failed: {e}",
    gotRecipe: "Recipe detected — please review and save.",
    bulkMins: "{n} min",
    bulkIngs: "{n} ingredients",
    unmatchedNote: "{n} lines not matched", unmatchedNote1: "1 line not matched",
    bulkEdited: "Changes applied — save with “Save selected”.",
    bulkSomeFailed: "{n} could not be saved.",
    err: { badPhoto: "This photo can’t be opened.", noText: "Please paste some text first.", noRecipes: "No valid recipes found — check the text or phrase it differently.", noRecipe: "No recipe found — try another photo or page, or add it manually.", invalid: "The result didn’t fit the recipe schema", noInput: "No photo and no URL given." },
  },
  lager: {
    title: "Stock", subtitle: "Pantry & fridge",
    stockHeading: "📦 Always-on stock", stockSub: "Always-in-the-house — tap = in stock. The shopping list skips these items.",
    fridgeHeading: "🧊 Fridge & fresh", fridgeSub: "What changes often. Maintain manually or scan by photo.",
    addCustom: "Add your own item…",
    fridgeItemPlaceholder: "e.g. ½ zucchini", fridgeQtyPlaceholder: "Qty/note", usedUp: "used up",
    fridgeEmpty: "Fridge is empty.<br>Type items or scan photos.",
    scan: "📷 Scan fridge", scanHint: "1–3 photos. The vision model detects visible food.",
    catalogHeading: "🧺 Add from catalog", catalogHint: "Tap items — with icons, just like the shopping list.",
    scanAnalyze: "Analyze photos", scanStaging: "Detected — review and add:",
    scanAdd: "Add to fridge list", scanLocked: "🔒 Scan needs your API key (Settings).", scanOffline: "Offline — the photo scan needs internet. You can still add items by hand.",
    onStockCount: "{n} in stock", scanNone: "Nothing detected — try a sharper photo.",
  },
  aiSet: {
    title: "AI settings",
    heading: "🔑 AI",
    on: "✓ Connected · {m}",
    month: "This month ≈ US${usd}",
    off: "Off. The app works fully without AI. Your own key adds photo capture, link import and the assistant.",
    open: "Open AI settings",
    setup: "Set up AI",
    connHeading: "🔑 Connection",
    intro: "AI runs on your own Anthropic account. You only pay for what you use.",
    step1: "Create an account and add credit (US$5 lasts a long time).",
    step2: "Create an API key and copy it.",
    step3: "Paste it here and connect.",
    stepLink: "Open the Anthropic console ↗",
    keyLabel: "API key",
    keyWeird: "That doesn’t look like an Anthropic key (it usually starts with sk-ant-). Connect anyway?",
    badChars: "Not saved: the key is incomplete or contains invalid characters. Copy the whole key from the console again.",
    connect: "Connect",
    show: "Show key",
    stored: "Key {k}",
    change: "Change key",
    retest: "Test connection",
    privacy: "The key stays on this device and goes straight to Anthropic, never to your Google Drive.",
    testing: "Testing…",
    saved: "✓ Saved and connected.",
    savedUntested: "Saved, but not tested: {e}",
    ok: "✓ Connection works ({m}).",
    notSaved: "✗ Not saved: {e}",
    none: "Please paste a key first.",
    removed: "Key removed. Everything else keeps working.",
    removeConfirm: "Remove the key from this device?",
    modelHeading: "🤖 Model for the assistant",
    modelNote: "Used for the assistant, meal plan and text. Photos and links are always read by {m}.",
    modelDesc: { haiku: "Fast and very cheap. Enough for most questions.", sonnet: "More thorough on tricky requests, about 20 times the price." },
    modelPrice: "US${i} / US${o} per 1M tokens (in / out)",
    langHeading: "🌍 Language of the AI",
    langLabel: "Answers and new recipes in",
    langNote: "Also applies to recipes from photos, links and text. The app itself and your saved recipes stay as they are.",
    langLimit: "The shopping list and stock know ingredient names in English and German. In other languages, ingredients are not sorted or matched with your stock.",
    langSaved: "✓ The AI now writes in {l}.",
    spendHeading: "📊 Cost",
    spendMonth: "This month ≈ US${usd} · {n} requests",
    spendMore: "Details per action",
    spendOver: "You have reached your warning amount of US${limit} this month. AI keeps working.",
    limitLabel: "Warn me at (US$ per month)",
    limitOff: "No warning",
    limitNote: "In US dollars, because Anthropic bills in dollars. Leave it empty for no warning. AI is never blocked.",
    limitSaved: "✓ Saved. You get a notice at US${limit}.",
    limitSavedOff: "✓ Saved. No warning.",
    limitBad: "Not saved: enter an amount from 0 to {max}.",
    noticeText: "AI this month ≈ US${usd}. That is past your warning amount of US${limit}.",
    noticeOpen: "See costs",
    spendNote: "Estimate at list price, this device only. Your Anthropic account is what counts.",
    knowsHeading: "What the AI knows about you",
    guide: {
      heading: "💡 Getting good answers",
      seesT: "What the assistant already knows",
      sees: ["Your cook profile, nutrition goal, pantry and fridge. You don’t need to repeat them.", "Your recipes as a list: name, category, time and good ratings. With a nutrition goal also calories and macros.", "It does not see ingredients or steps in that list. To change a recipe, open it and tap “Change with assistant”."],
      askT: "What a good request looks like",
      askNote: "Say for whom, how much time, what has to go in and what must stay out.",
      weak: "“Something with chickpeas”", weakOut: "You get loose ideas and have to ask again.",
      good: "“Chickpea dinner for 2, 25 minutes, one pan, no coriander”", goodOut: "The first answer has what it needs to fit.",
      tips: ["One wish at a time, then refine: “the second one, but milder”.", "If the same wish comes up every time, write it in the cook profile instead."],
      modelT: "Haiku or Sonnet?",
      haiku: "Haiku is enough for what to cook today, leftovers, cooking from stock, quick questions and small changes to a recipe.",
      sonnet: "Try Sonnet when many conditions must fit together: a whole week with several wishes, a new recipe with strict limits, or a big change such as making a cake vegan.",
      order: "Start with Haiku. If an answer misses a condition, say which one. If it misses again, switch to Sonnet above. It costs about 20 times as much per word.",
      photos: "Photos and links always use {m}, whatever you choose.",
      limitsT: "What to check yourself",
      limits: "The AI can be wrong. With allergies, always read the ingredients yourself. Calories and macros are estimates.",
    },
  },
  settings: {
    data: { heading: "📚 Back up & import recipes", note: "Bring in recipes from a file, or save your whole cookbook as one.", importNote: "A Citchen file (.json)", exportNote: "A backup, or to pass on; without your notes and photos", mdNote: "Text to paste into other apps" },
    title: "Settings",
    usageEmpty: "No AI calls on this device yet.", usageSince: "Since {d}",
    usageColAction: "Action", usageColCalls: "Calls", usageColAvg: "Ø tokens in / out", usageColCache: "from cache", usageColCost: "≈ US$",
    usageTotal: "Total", usageCopy: "📋 Copy as JSON", usageCopied: "✓ Copied — e.g. give it to Claude to update the costs in the V3 report.",
    usageClear: "Reset", usageClearConfirm: "Delete the usage log on this device?",
    usageAct: { assistant: "Assistant", planner: "Weekly-plan AI", capture_photo: "Photo capture", capture_url: "URL import", capture_text: "Paste text", capture_ideas: "AI ideas", fridge_scan: "Fridge scan", other: "Other" },
    lagerHeading: "🥫 Pantry & fridge", lagerNote: "Manage stock and fresh items — incl. photo scan.",
    lagerOpen: "📦 Open Stock",
    profileHeading: "👨‍🍳 Cook profile (for the AI)",
    profileNote: "Goes along with assistant, meal plan and AI ideas. Concrete helps most: “no mushrooms, lactose-free milk” says more than “healthy”. Empty fields are left out.",
    profileLevel: "Cooking level", profileDiet: "Diet", profileServings: "Servings",
    profileWeekday: "Weekdays", profileWeekend: "Weekend", profileShopping: "Shopping access",
    profileEquipment: "Kitchen equipment", profileSpices: "Spices on hand", profileNotes: "Extra notes (optional)",
    profileEx: { level: "e.g. beginner, likes clear steps", diet: "e.g. vegetarian, no mushrooms", weekend: "e.g. more time, baking", shopping: "e.g. small supermarket nearby", notes: "e.g. a child of 4 eats along" },
    profileSave: "Save profile", profileReset: "Reset to defaults",
    profileSaved: "✓ Profile saved.", profileResetDone: "✓ Reset to defaults.",
    profAi: {
      heading: "✨ Improve it with any AI",
      steps: ["Copy the profile. It comes with instructions for the AI.", "Paste it into Claude, ChatGPT or another AI and answer its questions.", "Paste the finished profile here."],
      copy: "📋 Copy profile", copied: "✓ Copied. Paste it into your AI.", copyFail: "Copying didn’t work here. Select the text below and copy it yourself.",
      pasteLabel: "Finished profile", placeholder: "Cooking level: …", apply: "Fill in",
      applied: "Filled in: {f}. Check the fields below, then tap “Save profile”.", same: "Nothing changed: the text matches your profile.",
      bad: "No profile found in this text. It needs lines such as “Diet: …”.",
    },
    goalHeading: "🎯 Nutrition goal", goalNote: "With a goal, the assistant and meal plan compare the calories and macros of your recipes with it, and AI ideas follow it. With calories or protein per day, each recipe and the meal plan also show how much of the day one serving covers. Stays on this device and only goes along with your own AI requests. Not medical advice.",
    goalPreset: "Focus", goalKcal: "Calories per day (optional)", goalProtein: "Protein per day in g (optional)",
    goalSave: "Save goal", goalReset: "Reset goal", goalSaved: "✓ Goal saved.", goalResetDone: "✓ Goal reset.", goalKcalRange: "Allowed: {min}–{max} kcal", goalProteinRange: "Allowed: {min}–{max} g",
    goalPresets: { balanced: "Balanced", highProtein: "High protein", lowCarb: "Low carb", lowFat: "Low fat", keto: "Keto", calorieAware: "Calorie-aware" },
    instrHeading: "🧠 Assistant instructions",
    instrNote: "How the assistant talks and thinks. The app fills the variables in curly braces on every request. Applies to this device only.",
    instrVarsHeading: "Variables",
    instrVar: { profile: "your cook profile (above)", stock: "pantry and spices on hand", fridge: "what is in the fridge right now (left out when it is empty)", recipes: "the list of your recipes", language: "the language you chose above for the AI" },
    instrFixed: "Always added by the app (not editable)",
    instrSave: "Save instructions", instrReset: "Reset instructions",
    instrSaved: "✓ Instructions saved.", instrResetDone: "✓ Default instructions restored.",
    instrMissing: "Missing from the text: {vars}. Without it, the assistant does not get that information.",
    instrCopy: "📋 Copy for any AI", instrAddBack: "Add back", instrSaveAnyway: "Save anyway",
    driveHeading: "☁️ Google Drive",
    driveNote: "Optional. Syncs <code>rezepte.json</code> across your devices — the app stays fully usable without Drive (local).",
    driveConnect: "Connect with Google", driveSync: "Sync now", driveDisconnect: "Disconnect",
    driveConnected: "☁️ Connected · {s}", driveNot: "Not connected — data only local on this device.",
    driveConfirmDisconnect: "Disconnect Drive? Recipes stay local; sync stops.",
    themeHeading: "🎨 Theme", themeSystem: "🌗 Follow system", themeLight: "☀️ Light", themeDark: "🌙 Dark",
    aboutHeading: "ℹ️ App", aboutLine: "Build {b} · {n} recipes · schema v3 · source: {src}",
    guideBtn: "ℹ️ Features & versions", srcDrive: "Google Drive", srcLocal: "local",
    move: {
      heading: "📦 Move to the new address",
      note: "On 5 December the app moves to a new address. What lives only in this browser (pantry, fridge, cook profile, instructions, meal plan, settings, friends link) comes along in this file: export on the old address, import on the new one. Your recipes move with you through Google Drive.",
      private: "🔒 This file is private: it contains the key of your friends link. Don’t share it with anyone, and delete it after the move.",
      keyNote: "Your AI key is not in the file — enter it again on the new address (under “AI” above).",
      exportBtn: "⬇️ Export move file", importBtn: "⬆️ Import move file",
      warnDirty: "Some recipe changes are not on Google Drive yet. Recipes move through Drive — sync first?",
      warnLocal: "The app is not connected to Google Drive. Your recipes are not in the move file — connect Google Drive (above) and sync first, or they stay on the old address.",
      syncFirst: "Sync first", exportAnyway: "Export anyway",
      syncFailed: "Sync did not work — no file created yet. Try again, or export anyway.",
      exported: "✓ Move file created. On the new address, read it in with “Import move file”.",
      exportFail: "Export failed: {msg}",
      conflictBody: "This address already has its own data for the areas below. Replace it with the data from the file? “Keep” leaves it as it is and imports only the rest.",
      replace: "Replace", keep: "Keep",
      imported: "✓ Move imported. The app reloads now.",
      nothing: "Nothing new — this address already has everything from the file.",
      readFail: "Could not read the file: {msg}",
      err: {
        notText: "Nothing imported: the file is not a text file.",
        tooBig: "Nothing imported: the file is larger than 2 MB.",
        notJson: "Nothing imported: the file is not valid JSON.",
        notMove: "Nothing imported: this is not a move file. Import recipe files in Settings with “Import recipes from file”.",
        newer: "Nothing imported: the file comes from a newer app version. Reload the app and try again.",
      },
      section: { lager: "Pantry & fridge", profile: "Cook profile", instructions: "Assistant instructions", planner: "Meal plan", balance: "Weekly balance targets", shoppingLink: "Shopping list link with your partner", friends: "Friends link", prefs: "Settings (theme, model, sorting, portions)" },
    },
  },
  longevity: {
    title: "Longevity Kitchen", sub: "What research says about eating well",
    intro: "What you cook most weeks matters more than any single superfood. These cards sum up what research says about food and a long, healthy life, and how sure it is. Most studies here show links, not proof. This is general information, not medical advice.",
    howRated: "How we rate the evidence",
    ratedBy: "The ratings are our own reading of the sources. No nutrition professional has checked them.",
    rating: { strong: "Strong", mixed: "Mixed", weak: "Weak", guideline: "Guideline" },
    ratingNote: {
      strong: "Large studies agree, and no major question is open.",
      mixed: "There is real support, but the effect is small, the studies disagree or there are few trials.",
      weak: "Small or disputed evidence, often oversold.",
      guideline: "Official or expert advice, not a study result.",
    },
    evidence: "Where this comes from", loading: "Loading…",
    loadError: "The topics could not be loaded. Check your connection and open this page again.",
    checked: "Sources last checked: {d}.",
    noAdvice: "General information, not medical advice.",
    daily: {
      title: "Topic of the day", hide: "Hide until tomorrow",
      all: "All daily topics", allNote: "{n} short reads to look up again",
      setting: "Show a short food topic on the start page each day",
    },
  },
  balance: {
    title: "Your week", known: "{n} of {m} days so far known. Days without an entry are simply unknown.",
    range: "{min}–{max}", upTo: "up to {max}",
    spoken: "{group}: {eaten} eaten, {planned} planned, target {goal} a week",
    keyEaten: "eaten", keyPlanned: "planned", keyOpen: "room up to your target",
    add: "+ I ate something else", targets: "Change targets",
    meals: "This week’s meals ({n})", noGroup: "Food group unknown", leftover: "leftovers", leftoverPlanned: "leftovers, planned", remove: "Remove: {what}",
    note: "“Cooked” in the meal plan and “Cooked today” in a recipe fill this in. A dish counts for the food that brings most of its protein. Only on this device.",
    addTitle: "What did you eat?", when: "Which day?", today: "Today",
    addNote: "One tap is enough. Pick what mattered most on the plate.",
    targetsTitle: "Your weekly targets", targetsNote: "How many main meals a week, from least to most. These are our starting values, not an official guideline. Set what suits you.",
    least: "{group}, at least", most: "{group}, at most", reset: "Back to starting values",
    line: "🌱 Weekly balance:", failed: "Couldn’t save that: {e}",
  },
  feedback: {
    title: "Send feedback",
    intro: "Tell us what broke or what you miss. It goes straight to the person who builds Citchen.",
    kindLabel: "What is it about?",
    kind: { bug: "Something is broken", idea: "I have an idea", other: "Something else" },
    message: "Your message",
    placeholder: "What did you do, and what happened?",
    contact: "E-mail, if you’d like an answer (optional)",
    sentAlong: "Sent along: {app} · {device}.",
    privacy: "Privacy",
    send: "Send",
    sending: "Sending…",
    empty: "Please write a message first.",
    err: {
      offline: "Not sent: you seem to be offline. Try again when you’re back online, or send it by e-mail.",
      rate: "Not sent: a lot of feedback is coming in right now. Try again in an hour, or send it by e-mail.",
      failed: "Not sent: that didn’t work. Try again, or send it by e-mail.",
    },
    byMail: "Send by e-mail instead",
    thanks: "Thank you!",
    thanksNote: "Your feedback has arrived.",
    again: "Send more feedback",
  },
  guide: {
    title: "Features & versions", version: "Citchen v{v}", updated: "Updated: {d}",
    changelogHeading: "🆕 What's new",
    feats: {
      cookbookT: "📖 Cookbook", cookbookB: "See what you can cook now, browse, search, filter by category/cuisine/season, favorites & ratings.",
      captureT: "✏️ Capture recipes", captureB: "Manual, photo scan (AI) or URL import (AI) — always reviewed before saving. On Android, you can also share a photo from your gallery to the installed app.",
      cookingT: "👨‍🍳 Cooking mode", cookingB: "Full screen, portion scaler, step timers, screen stays on.",
      plannerT: "🗓️ Meal plan", plannerB: "Automatic weekly plan: everyday/weekend, lock days, reroll, leftover days. Tap “🍳 Cooked” on a day once you’ve made it. Above the days you see the calories of the week, for one serving of each dinner.",
      shoppingT: "🛒 Shopping list", shoppingB: "Generated from the plan; in-stock items subtracted automatically. Move ticked-off fresh food to stock with one tap.",
      lagerT: "📦 Stock", lagerB: "Always-on pantry (on/off) + fridge fresh items with AI photo scan.",
      aiT: "🤖 AI features", aiB: "With your own Anthropic key (Settings → AI).",
    },
  },
  tour: {
    show: "Show tour", next: "Next", skip: "Skip", done: "Got it", aiSkip: "Continue without AI",
    cookbookT: "Your cookbook", cookbookB: "All your recipes in one place. Search by name or ingredient, and tap Filter to sort or narrow it down.",
    recipeT: "A recipe", recipeB: "Give hearts and stars to your favourites. This button puts the ingredients you’re missing on your shopping list.",
    cookingT: "Cooking mode", cookingB: "Large text, timers in the steps, and the screen stays on. Switch here between the overview and one step at a time.",
    lagerT: "Your stock", lagerB: "Tap what you always have at home. These ingredients stay off your shopping list, and the start page shows what you can cook with them.",
    shoppingT: "Shopping list", shoppingB: "Sorted by aisle. Share the list with your household here, or send friends a link so they can suggest items.",
    plannerT: "Meal plan", plannerB: "Get a suggested week, lock the days you like, and turn the plan into a shopping list.",
    captureT: "Add recipes", captureB: "Photograph a cookbook or paste a link, and the AI turns it into a recipe. Without AI, you type it in yourself. Tap + on the start page, or find it in the ☰ menu.",
    assistantT: "AI assistant", assistantB: "Ask for ideas, have recipes adjusted or new ones written. It’s optional: everything else works without AI.",
    aiT: "Set up AI (optional)", aiB: "You need your own key, a kind of password for the AI. A question usually costs less than a cent, a photo a few cents. You can change how the assistant answers in the AI settings.",
    googleT: "Back up and share", googleB: "You can connect Google Drive in the ☰ menu. Your recipes are then backed up and the same on all your devices. You can also find this tour there again.",
  },
  errors: {
    nokey: "No API key set.",
    offline: "Offline — AI needs an internet connection.",
    auth: "The API key is invalid or was revoked.",
    ratelimit: "Too many requests — wait a minute and try again.",
    overloaded: "Anthropic is overloaded right now — try again shortly.",
    refusal: "The AI declined this request. Phrase it differently or use another source.",
    credit: "Your Anthropic account has no credit left.",
    creditLink: "Add credit",
    api: "AI error: {e}",
    unknown: "Something went wrong.",
  },
};

/* ============================================================
   Englische Namen der deutsch gespeicherten Werte
   ============================================================ */
const DAY_EN = { Mo: "Mon", Di: "Tue", Mi: "Wed", Do: "Thu", Fr: "Fri", Sa: "Sat", So: "Sun" };
export const DE_MONTHS = ["Januar","Februar","März","April","Mai","Juni","Juli","August","September","Oktober","November","Dezember"];
export const EN_MONTHS = ["January","February","March","April","May","June","July","August","September","October","November","December"];
const CUISINE_EN = {
  "Asiatisch": "Asian", "Deutsch": "German", "Französisch": "French",
  "International": "International", "Italienisch": "Italian",
  "Mediterran": "Mediterranean", "Mexikanisch": "Mexican", "Middle Eastern": "Middle Eastern",
};
const SEASON_EN = {
  "Frühling": "Spring", "Herbst": "Autumn", "Sommer": "Summer", "Spätsommer": "Late summer", "Winter": "Winter",
};
const DIFFICULTY_EN = {
  "einfach": "easy", "mittel": "medium", "aufwändig": "challenging",
};
const CATEGORY_EN = {
  "Frühstück & Brunch": "Breakfast & brunch",
  "Schnelle Wochentags-Gerichte": "Quick weekday meals",
  "Pasta & Nudeln": "Pasta & noodles",
  "Reis & Getreide": "Rice & grains",
  "Suppen & Eintöpfe": "Soups & stews",
  "Salate & leichte Gerichte": "Salads & light meals",
  "Wochenend-Gerichte": "Weekend dishes",
  "Vegetarische Hauptgerichte": "Vegetarian mains",
  "Deutsche Hausmannskost": "German home cooking",
  "Middle Eastern & Mediterran": "Middle Eastern & Mediterranean",
  "Asiatisch inspiriert": "Asian-inspired",
  "Backen: Brot & Herzhaftes": "Baking: bread & savory",
  "Backen: Süßes & Kuchen": "Baking: sweets & cakes",
  "Muffins & Kleingebäck": "Muffins & small bakes",
  "Sourdough & Sauerteig": "Sourdough",
  "Grundrezepte & Basissoßen": "Basics & base sauces",
};
