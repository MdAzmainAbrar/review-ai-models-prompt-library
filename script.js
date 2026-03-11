const STORAGE_KEY = "promptLibraryItems";
const NOTES_STORAGE_KEY = "promptNotes";
const EXPORT_SCHEMA_VERSION = 1;
const EXPORT_FILE_PREFIX = "prompt-library-export";
const MAX_PINNED_PROMPTS = 3;
const THEME_STORAGE_KEY = "promptLibraryTheme";
const ISO_8601_UTC_REGEX = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;


const TEMPLATES = [
    {
        title: "Blog Post Outline",
        model: "gpt-5.3-codex",
        tags: ["writing", "blog"],
        content: "Create a detailed blog post outline about: [TOPIC]\n\nInclude:\n- A compelling title\n- Introduction hook\n- 5 main sections with sub-points\n- Key takeaways\n- Conclusion\n\nMake it SEO-friendly and engaging.",
    },
    {
        title: "Code Review",
        model: "gpt-5.3-codex",
        tags: ["coding", "review"],
        content: "Review the following code for:\n1. Bugs and logical errors\n2. Performance issues\n3. Security vulnerabilities\n4. Code style and readability\n\nProvide specific, actionable suggestions:\n\n```\n[PASTE CODE HERE]\n```",
    },
    {
        title: "Summarise Text",
        model: "gpt-5.3-codex",
        tags: ["writing", "summary"],
        content: "Summarise the following text:\n\n[PASTE TEXT HERE]\n\nProvide:\n- A 2-sentence summary\n- 5 key bullet points\n- Any important caveats or nuances",
    },
    {
        title: "Translate to English",
        model: "gpt-5.3-codex",
        tags: ["translation"],
        content: "Translate the following text to English. Preserve the original tone, style, and meaning as closely as possible. Note any idioms or cultural references that don't translate directly.\n\n[PASTE TEXT HERE]",
    },
    {
        title: "Debug Code",
        model: "gpt-5.3-codex",
        tags: ["coding", "debug"],
        content: "Debug the following code:\n\n```\n[PASTE CODE HERE]\n```\n\n1. Identify the bug(s)\n2. Explain why each bug occurs\n3. Provide a corrected version\n4. Suggest how to prevent similar bugs",
    },
    {
        title: "Professional Email",
        model: "gpt-5.3-codex",
        tags: ["writing", "email"],
        content: "Write a professional email with these details:\n- Topic: [TOPIC]\n- Recipient: [WHO]\n- Tone: [formal / friendly / assertive]\n- Goal: [what you want the reader to do]\n\nInclude: subject line, greeting, body paragraphs, call-to-action, sign-off.",
    },
    {
        title: "Explain Like I'm a Beginner",
        model: "gpt-5.3-codex",
        tags: ["learning", "explanation"],
        content: "Explain [CONCEPT] as if I'm a complete beginner.\n\nUse:\n- Simple, jargon-free language\n- A real-world analogy\n- A short, concrete example\n- A 3-step summary at the end",
    },
    {
        title: "Unit Test Generator",
        model: "gpt-5.3-codex",
        tags: ["coding", "testing"],
        content: "Write comprehensive unit tests for the following function:\n\n```\n[PASTE FUNCTION HERE]\n```\n\nCover:\n- Happy path (expected inputs)\n- Edge cases (empty, null, boundary values)\n- Error cases (invalid inputs, exceptions)\n\nUse [Jest / pytest / your preferred framework].",
    },
];
const form = document.getElementById("prompt-form");
const titleInput = document.getElementById("prompt-title");
const modelInput = document.getElementById("prompt-model");
const contentInput = document.getElementById("prompt-content");
const promptList = document.getElementById("prompt-list");
const themeToggleButton = document.getElementById("theme-toggle");
const ratingSort = document.getElementById("rating-sort");
const exportPromptsButton = document.getElementById("export-prompts-btn");
const importPromptsButton = document.getElementById("import-prompts-btn");
const importFileInput = document.getElementById("import-file-input");
const searchInput = document.getElementById("prompt-search");
const tagFilterBar = document.getElementById("tag-filter-bar");
const liveCounter = document.getElementById("live-counter");
const tagsInput = document.getElementById("prompt-tags");
const templatesBtn = document.getElementById("templates-btn");
const templatesPanel = document.getElementById("templates-panel");


let activeSearchQuery = "";
let activeTagFilter = "";


function validateModelName(modelName) {
    if (typeof modelName !== "string" || modelName.trim().length === 0) {
        throw new Error("Model name must be a non-empty string.");
    }
    if (modelName.trim().length > 100) {
        throw new Error("Model name must be 100 characters or fewer.");
    }
    return modelName.trim();
}


function validateISODateString(value, fieldName) {
    if (typeof value !== "string" || !ISO_8601_UTC_REGEX.test(value) || Number.isNaN(Date.parse(value))) {
        throw new Error(`${fieldName} must be a valid ISO 8601 UTC string (YYYY-MM-DDTHH:mm:ss.sssZ).`);
    }
}


function looksLikeCode(text) {
    return /[{}();=<>]|function\s|\bconst\b|\blet\b|\bvar\b/.test(text);
}


function estimateTokens(text, isCode) {
    if (typeof text !== "string") {
        throw new Error("Text must be a string.");
    }
    if (typeof isCode !== "boolean") {
        throw new Error("isCode must be a boolean.");
    }


    const words = text.trim().split(/\s+/).filter(Boolean).length;
    const chars = text.length;
    const multiplier = isCode ? 1.3 : 1;
    const min = Math.ceil(0.75 * words * multiplier);
    const max = Math.ceil(0.25 * chars * multiplier);
    const reference = Math.max(min, max);
    let confidence = "high";


    if (reference >= 1000 && reference <= 5000) {
        confidence = "medium";
    } else if (reference > 5000) {
        confidence = "low";
    }


    return { min, max, confidence };
}


function validateMetadataObject(metadata) {
    if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) {
        throw new Error("Metadata must be an object.");
    }
    validateModelName(metadata.model);
    validateISODateString(metadata.createdAt, "createdAt");
    validateISODateString(metadata.updatedAt, "updatedAt");
    if (Date.parse(metadata.updatedAt) < Date.parse(metadata.createdAt)) {
        throw new Error("updatedAt must be greater than or equal to createdAt.");
    }
    if (!metadata.tokenEstimate || typeof metadata.tokenEstimate !== "object") {
        throw new Error("tokenEstimate must be an object.");
    }
    if (
        typeof metadata.tokenEstimate.min !== "number" ||
        typeof metadata.tokenEstimate.max !== "number"
    ) {
        throw new Error("tokenEstimate min and max must be numbers.");
    }
    if (!["high", "medium", "low"].includes(metadata.tokenEstimate.confidence)) {
        throw new Error("tokenEstimate confidence must be high, medium, or low.");
    }
}


function trackModel(modelName, content) {
    const model = validateModelName(modelName);
    if (typeof content !== "string" || content.trim().length === 0) {
        throw new Error("Content must be a non-empty string.");
    }


    const createdAt = new Date().toISOString();
    return {
        model,
        createdAt,
        updatedAt: createdAt,
        tokenEstimate: estimateTokens(content, looksLikeCode(content)),
    };
}


function updateTimestamps(metadata) {
    validateMetadataObject(metadata);
    const updatedAt = new Date().toISOString();
    if (Date.parse(updatedAt) < Date.parse(metadata.createdAt)) {
        throw new Error("updatedAt must be greater than or equal to createdAt.");
    }
    return {
        ...metadata,
        updatedAt,
    };
}


function normalizePrompt(prompt) {
    const safeTitle = String(prompt.title ?? "").trim();
    const safeContent = String(prompt.content ?? "");
    const existingMetadata = prompt.metadata;
    let metadata;


    try {
        validateMetadataObject(existingMetadata);
        metadata = existingMetadata;
    } catch (error) {
        const fallbackDate = typeof prompt.id === "number" ? new Date(prompt.id) : new Date();
        const fallbackCreatedAt = Number.isNaN(fallbackDate.getTime())
            ? new Date().toISOString()
            : fallbackDate.toISOString();
        metadata = {
            model: "Unknown Model",
            createdAt: fallbackCreatedAt,
            updatedAt: fallbackCreatedAt,
            tokenEstimate: estimateTokens(safeContent, looksLikeCode(safeContent)),
        };
    }


    return {
        ...prompt,
        title: safeTitle,
        content: safeContent,
        pinned: prompt.pinned === true,
        rating:
            Number.isInteger(prompt.rating) && prompt.rating >= 1 && prompt.rating <= 5
                ? prompt.rating
                : 0,
        tags: Array.isArray(prompt.tags)
            ? prompt.tags.map((t) => String(t).trim()).filter(Boolean)
            : [],
        useCount: Number.isInteger(prompt.useCount) && prompt.useCount >= 0 ? prompt.useCount : 0,
        history: Array.isArray(prompt.history) ? prompt.history.slice(0, 10) : [],
        metadata,
    };
}


function getPrompts() {
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        const prompts = raw ? JSON.parse(raw) : [];
        if (!Array.isArray(prompts)) return [];
        return prompts.map((prompt) => normalizePrompt(prompt));
    } catch (error) {
        console.error("Failed to read prompts from localStorage", error);
        return [];
    }
}


function savePrompts(prompts) {
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(prompts));
        return true;
    } catch (error) {
        const message =
            error && error.name === "QuotaExceededError"
                ? "Unable to save prompts: local storage is full."
                : "Unable to save prompts right now.";
        window.alert(message);
        console.error("Failed to save prompts to localStorage", error);
        return false;
    }
}


function getNotesStore() {
    try {
        const raw = localStorage.getItem(NOTES_STORAGE_KEY);
        const parsed = raw ? JSON.parse(raw) : {};
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};


        return Object.entries(parsed).reduce((acc, [promptId, notes]) => {
            if (!Array.isArray(notes)) return acc;
            acc[promptId] = notes
                .filter((note) => note && typeof note === "object")
                .map((note) => ({
                    id: String(note.id || `note-${Date.now()}`),
                    content: String(note.content ?? note.text ?? ""),
                    createdAt: Number(note.createdAt) || Date.now(),
                    updatedAt: Number(note.updatedAt) || Date.now(),
                }));
            return acc;
        }, {});
    } catch (error) {
        console.error("Failed to read notes from localStorage", error);
        return {};
    }
}


function saveNotesStore(notesStore) {
    try {
        localStorage.setItem(NOTES_STORAGE_KEY, JSON.stringify(notesStore));
        return true;
    } catch (error) {
        const message =
            error && error.name === "QuotaExceededError"
                ? "Unable to save notes: local storage is full."
                : "Unable to save notes right now.";
        window.alert(message);
        console.error("Failed to save notes to localStorage", error);
        return false;
    }
}


function getPromptNotes(promptId) {
    const notesStore = getNotesStore();
    return Array.isArray(notesStore[promptId]) ? notesStore[promptId] : [];
}


function setPromptNotes(promptId, notes) {
    const notesStore = getNotesStore();
    notesStore[promptId] = notes;
    return saveNotesStore(notesStore);
}


function deletePromptNotes(promptId) {
    const notesStore = getNotesStore();
    if (notesStore[promptId]) {
        delete notesStore[promptId];
        saveNotesStore(notesStore);
    }
}


function getPromptIdKey(prompt) {
    if (!prompt || typeof prompt !== "object" || Array.isArray(prompt)) {
        throw new Error("Prompt must be an object.");
    }
    const { id } = prompt;
    if (typeof id === "number" && Number.isFinite(id)) {
        return String(id);
    }
    if (typeof id === "string" && id.trim().length > 0) {
        return id.trim();
    }
    throw new Error("Prompt ID must be a non-empty string or finite number.");
}


function validatePromptForTransfer(prompt, index) {
    const normalizedPrompt = normalizePrompt(prompt);
    getPromptIdKey(normalizedPrompt);
    if (!normalizedPrompt.title) {
        throw new Error(`Prompt at index ${index} must include a title.`);
    }
    if (!normalizedPrompt.content) {
        throw new Error(`Prompt at index ${index} must include content.`);
    }
    validateMetadataObject(normalizedPrompt.metadata);
    return normalizedPrompt;
}


function normalizeNotesStore(rawNotesStore) {
    if (rawNotesStore === undefined) {
        return {};
    }
    if (!rawNotesStore || typeof rawNotesStore !== "object" || Array.isArray(rawNotesStore)) {
        throw new Error("Notes must be an object keyed by prompt ID.");
    }


    return Object.entries(rawNotesStore).reduce((acc, [promptId, notes]) => {
        if (!Array.isArray(notes)) {
            throw new Error(`Notes for prompt ID "${promptId}" must be an array.`);
        }
        acc[promptId] = notes
            .filter((note) => note && typeof note === "object")
            .map((note) => ({
                id: String(note.id || `note-${Date.now()}`),
                content: String(note.content ?? note.text ?? ""),
                createdAt: Number(note.createdAt) || Date.now(),
                updatedAt: Number(note.updatedAt) || Date.now(),
            }));
        return acc;
    }, {});
}


function ensureUniquePromptIds(prompts, sourceLabel) {
    const seen = new Set();
    prompts.forEach((prompt, index) => {
        const idKey = getPromptIdKey(prompt);
        if (seen.has(idKey)) {
            throw new Error(`Duplicate prompt ID "${idKey}" found in ${sourceLabel} at index ${index}.`);
        }
        seen.add(idKey);
    });
}


function buildExportStatistics(prompts) {
    const totalPrompts = prompts.length;
    const totalRating = prompts.reduce((sum, prompt) => sum + (Number(prompt.rating) || 0), 0);
    const averageRating = totalPrompts === 0 ? 0 : Number((totalRating / totalPrompts).toFixed(2));
    const usageByModel = prompts.reduce((acc, prompt) => {
        const model = prompt.metadata.model;
        acc[model] = (acc[model] || 0) + 1;
        return acc;
    }, {});
    const mostUsedModel =
        Object.entries(usageByModel).sort((a, b) => b[1] - a[1])[0]?.[0] || "N/A";


    return {
        totalPrompts,
        averageRating,
        mostUsedModel,
    };
}


function createExportPayload(prompts, notes) {
    return {
        version: EXPORT_SCHEMA_VERSION,
        exportedAt: new Date().toISOString(),
        statistics: buildExportStatistics(prompts),
        prompts,
        notes,
    };
}


function toFileTimestamp(dateIso) {
    return dateIso.replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}


function sanitizeFileSegment(value) {
    return String(value || "prompt")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 40) || "prompt";
}


function triggerJsonDownload(payload, suffix = "") {
    const jsonString = JSON.stringify(payload, null, 2);
    const blob = new Blob([jsonString], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    const fileStamp = toFileTimestamp(payload.exportedAt);
    link.href = url;
    link.download = `${EXPORT_FILE_PREFIX}-${fileStamp}${suffix}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
}


function exportPrompts() {
    try {
        const prompts = getPrompts().map((prompt, index) => validatePromptForTransfer(prompt, index));
        ensureUniquePromptIds(prompts, "stored prompts");
        if (prompts.length === 0) {
            throw new Error("No prompts available to export.");
        }


        const notesStore = normalizeNotesStore(getNotesStore());
        prompts.forEach((prompt) => {
            const promptId = getPromptIdKey(prompt);
            const promptNotes = Object.hasOwn(notesStore, promptId) ? notesStore[promptId] : [];
            const payload = createExportPayload([prompt], { [promptId]: promptNotes });
            const suffix = `-${sanitizeFileSegment(prompt.title)}-${sanitizeFileSegment(promptId)}`;
            triggerJsonDownload(payload, suffix);
        });


        window.alert(`Exported ${prompts.length} prompt file(s) successfully.`);
    } catch (error) {
        window.alert(`Export failed: ${error.message || "unknown error"}`);
    }
}


function validateImportPayload(payload) {
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
        throw new Error("Import file must be a JSON object.");
    }
    if (payload.version !== EXPORT_SCHEMA_VERSION) {
        throw new Error(
            `Unsupported export version ${payload.version}. Expected version ${EXPORT_SCHEMA_VERSION}.`
        );
    }


    validateISODateString(payload.exportedAt, "exportedAt");


    if (!Array.isArray(payload.prompts)) {
        throw new Error("Import file must include a prompts array.");
    }


    const prompts = payload.prompts.map((prompt, index) => validatePromptForTransfer(prompt, index));
    ensureUniquePromptIds(prompts, "import file");


    return {
        prompts,
        notes: normalizeNotesStore(payload.notes),
    };
}


function restoreImportBackup(promptsBackup, notesBackup) {
    if (promptsBackup === null) {
        localStorage.removeItem(STORAGE_KEY);
    } else {
        localStorage.setItem(STORAGE_KEY, promptsBackup);
    }


    if (notesBackup === null) {
        localStorage.removeItem(NOTES_STORAGE_KEY);
    } else {
        localStorage.setItem(NOTES_STORAGE_KEY, notesBackup);
    }
}


function createUniquePromptId(existingIdSet) {
    let candidateId = Date.now();
    while (existingIdSet.has(String(candidateId))) {
        candidateId += 1;
    }
    return candidateId;
}


function mergeImportedData(existingPrompts, importedPrompts, existingNotes, importedNotes) {
    const mergedPrompts = [...existingPrompts];
    const promptIdSet = new Set(mergedPrompts.map((prompt) => getPromptIdKey(prompt)));
    const mergedNotes = { ...existingNotes };


    importedPrompts.forEach((prompt) => {
        const sourceIdKey = getPromptIdKey(prompt);
        let promptToAdd = prompt;
        let targetIdKey = sourceIdKey;


        if (promptIdSet.has(sourceIdKey)) {
            const newId = createUniquePromptId(promptIdSet);
            promptToAdd = { ...prompt, id: newId };
            targetIdKey = String(newId);
        }


        promptIdSet.add(targetIdKey);
        mergedPrompts.push(promptToAdd);


        if (Object.hasOwn(importedNotes, sourceIdKey)) {
            mergedNotes[targetIdKey] = importedNotes[sourceIdKey];
        }
    });


    return { mergedPrompts, mergedNotes };
}


async function importPrompts(file) {
    if (!file) {
        throw new Error("Please choose a JSON export file.");
    }


    const promptsBackup = localStorage.getItem(STORAGE_KEY);
    const notesBackup = localStorage.getItem(NOTES_STORAGE_KEY);


    try {
        const rawText = await file.text();
        let parsed;
        try {
            parsed = JSON.parse(rawText);
        } catch (error) {
            throw new Error("Import file is not valid JSON.");
        }


        const imported = validateImportPayload(parsed);
        const existingPrompts = getPrompts();
        const existingNotes = normalizeNotesStore(getNotesStore());


        const merged = mergeImportedData(
            existingPrompts,
            imported.prompts,
            existingNotes,
            imported.notes
        );
        const promptsToSave = merged.mergedPrompts;
        const notesToSave = merged.mergedNotes;
        const modeLabel = "merge";


        if (!savePrompts(promptsToSave)) {
            throw new Error("Failed to save imported prompts.");
        }
        if (!saveNotesStore(notesToSave)) {
            throw new Error("Failed to save imported notes.");
        }


        renderPrompts();
        window.alert(`Import complete (${modeLabel}). ${promptsToSave.length} prompt(s) now stored.`);
    } catch (error) {
        restoreImportBackup(promptsBackup, notesBackup);
        throw new Error(`Import failed and was rolled back: ${error.message || "unknown error"}`);
    }
}


function previewText(content, maxWords = 10) {
    const words = content.trim().split(/\s+/).filter(Boolean);
    if (words.length <= maxWords) return words.join(" ");
    return `${words.slice(0, maxWords).join(" ")}...`;
}


function renderSidebarStats() {
    const prompts = getPrompts();
    const total = prompts.length;
    const pinned = prompts.filter((p) => p.pinned).length;
    const rated = prompts.filter((p) => p.rating > 0);
    const avgRating = rated.length === 0
        ? "—"
        : (rated.reduce((s, p) => s + p.rating, 0) / rated.length).toFixed(1);
    const totalUses = prompts.reduce((s, p) => s + (p.useCount || 0), 0);

    const modelCount = {};
    prompts.forEach((p) => {
        const m = p.metadata.model;
        modelCount[m] = (modelCount[m] || 0) + 1;
    });
    const topModel = Object.entries(modelCount).sort((a, b) => b[1] - a[1])[0]?.[0] || "—";

    const tagSet = new Set();
    prompts.forEach((p) => p.tags.forEach((t) => tagSet.add(t)));

    const set = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
    set("stat-total", total);
    set("stat-pinned", pinned);
    set("stat-rating", avgRating);
    set("stat-uses", totalUses);
    set("stat-model", topModel);
    set("stat-tags", tagSet.size);
}


function toReadableDate(isoDate) {
    try {
        validateISODateString(isoDate, "date");
        return new Date(isoDate).toLocaleString();
    } catch (error) {
        return "Invalid date";
    }
}


function parseTags(raw) {
    return String(raw || "").split(",").map((t) => t.trim()).filter(Boolean);
}


function copyToClipboard(text) {
    if (navigator.clipboard && window.isSecureContext) {
        return navigator.clipboard.writeText(text);
    }
    const el = document.createElement("textarea");
    el.value = text;
    el.style.cssText = "position:fixed;opacity:0;pointer-events:none";
    document.body.appendChild(el);
    el.select();
    try { document.execCommand("copy"); } catch (_) { /* noop */ }
    el.remove();
    return Promise.resolve();
}


function rebuildTagFilterBar(allPrompts) {
    if (!tagFilterBar) return;
    const tagSet = new Set();
    allPrompts.forEach((p) => p.tags.forEach((t) => tagSet.add(t)));
    const tags = [...tagSet].sort();

    if (tags.length === 0) {
        tagFilterBar.innerHTML = "";
        tagFilterBar.classList.add("hidden");
        return;
    }

    tagFilterBar.classList.remove("hidden");
    tagFilterBar.innerHTML = "";
    const label = document.createElement("span");
    label.className = "tag-filter-label";
    label.textContent = "Filter by tag:";
    tagFilterBar.appendChild(label);

    tags.forEach((tag) => {
        const pill = document.createElement("button");
        pill.type = "button";
        pill.className = `tag-filter-pill${activeTagFilter === tag ? " is-active" : ""}`;
        pill.textContent = tag;
        pill.addEventListener("click", () => {
            activeTagFilter = activeTagFilter === tag ? "" : tag;
            renderPrompts();
        });
        tagFilterBar.appendChild(pill);
    });

    if (activeTagFilter) {
        const clear = document.createElement("button");
        clear.type = "button";
        clear.className = "tag-filter-clear";
        clear.textContent = "✕ Clear filter";
        clear.addEventListener("click", () => { activeTagFilter = ""; renderPrompts(); });
        tagFilterBar.appendChild(clear);
    }
}


function buildInlineEditForm(prompt, onSave, onCancel) {
    const wrap = document.createElement("div");
    wrap.className = "card-edit-form hidden";

    const editTitleInput = document.createElement("input");
    editTitleInput.type = "text";
    editTitleInput.className = "card-edit-input";
    editTitleInput.value = prompt.title;
    editTitleInput.maxLength = 120;
    editTitleInput.placeholder = "Prompt title";

    const editModelInput = document.createElement("input");
    editModelInput.type = "text";
    editModelInput.className = "card-edit-input";
    editModelInput.value = prompt.metadata.model;
    editModelInput.maxLength = 100;
    editModelInput.placeholder = "Model name";

    const editTagsInput = document.createElement("input");
    editTagsInput.type = "text";
    editTagsInput.className = "card-edit-input";
    editTagsInput.value = prompt.tags.join(", ");
    editTagsInput.placeholder = "Tags (comma-separated)";

    const editContentInput = document.createElement("textarea");
    editContentInput.className = "card-edit-textarea";
    editContentInput.value = prompt.content;
    editContentInput.rows = 5;

    const actions = document.createElement("div");
    actions.className = "card-edit-actions";

    const saveBtn = document.createElement("button");
    saveBtn.type = "button";
    saveBtn.className = "note-btn note-save";
    saveBtn.textContent = "Save Edit";
    saveBtn.addEventListener("click", () => {
        const newTitle = editTitleInput.value.trim();
        const newModel = editModelInput.value.trim();
        const newContent = editContentInput.value.trim();
        const newTags = parseTags(editTagsInput.value);
        if (!newTitle || !newContent || !newModel) {
            window.alert("Title, model, and content are required.");
            return;
        }
        onSave(newTitle, newModel, newContent, newTags);
    });

    const cancelBtn = document.createElement("button");
    cancelBtn.type = "button";
    cancelBtn.className = "note-btn note-delete";
    cancelBtn.textContent = "Cancel";
    cancelBtn.addEventListener("click", onCancel);

    actions.append(saveBtn, cancelBtn);
    wrap.append(editTitleInput, editModelInput, editTagsInput, editContentInput, actions);
    return wrap;
}


function buildHistoryPanel(prompt) {
    const panel = document.createElement("div");
    panel.className = "history-panel hidden";

    const heading = document.createElement("h4");
    heading.className = "history-panel-title";
    heading.textContent = "Version History";
    panel.appendChild(heading);

    if (!prompt.history || prompt.history.length === 0) {
        const empty = document.createElement("p");
        empty.className = "notes-empty";
        empty.textContent = "No history yet. Edit this prompt to start tracking versions.";
        panel.appendChild(empty);
        return panel;
    }

    prompt.history.forEach((entry, idx) => {
        const item = document.createElement("div");
        item.className = "history-entry";

        const meta = document.createElement("div");
        meta.className = "history-entry-meta";
        meta.textContent = `v${prompt.history.length - idx}  ·  ${new Date(entry.savedAt).toLocaleString()}  ·  ${entry.model}`;

        const preview = document.createElement("p");
        preview.className = "history-entry-preview";
        preview.textContent = previewText(entry.content, 14);

        const restoreBtn = document.createElement("button");
        restoreBtn.type = "button";
        restoreBtn.className = "note-btn note-edit";
        restoreBtn.textContent = "Restore";
        restoreBtn.addEventListener("click", () => {
            if (!window.confirm(`Restore to version from ${new Date(entry.savedAt).toLocaleString()}? Current version will be saved to history.`)) return;
            const prompts = getPrompts();
            const current = prompts.find((p) => p.id === prompt.id);
            if (!current) return;
            const newHistory = [
                { title: current.title, model: current.metadata.model, content: current.content, tags: current.tags, savedAt: Date.now() },
                ...current.history,
            ].slice(0, 10);
            const updated = prompts.map((p) =>
                p.id === prompt.id
                    ? {
                          ...p,
                          title: entry.title,
                          content: entry.content,
                          tags: entry.tags || p.tags,
                          history: newHistory,
                          metadata: {
                              ...updateTimestamps(p.metadata),
                              model: entry.model || p.metadata.model,
                              tokenEstimate: estimateTokens(entry.content, looksLikeCode(entry.content)),
                          },
                      }
                    : p
            );
            if (savePrompts(updated)) renderPrompts();
        });

        item.append(meta, preview, restoreBtn);
        panel.appendChild(item);
    });

    return panel;
}


function applyTheme(themeName) {
    const resolvedTheme = themeName === "light" ? "light" : "dark";
    document.body.setAttribute("data-theme", resolvedTheme);
    if (themeToggleButton) {
        const isLight = resolvedTheme === "light";
        themeToggleButton.textContent = isLight ? "Dark Mode" : "Light Mode";
        themeToggleButton.setAttribute("aria-pressed", String(isLight));
    }
}


function initializeTheme() {
    const storedTheme = localStorage.getItem(THEME_STORAGE_KEY);
    applyTheme(storedTheme === "light" ? "light" : "dark");
}


function renderPrompts() {
    try {
        const allPrompts = getPrompts();

        allPrompts.sort((a, b) => {
            if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
            if (ratingSort && ratingSort.value === "highest-rated") {
                return (
                    b.rating - a.rating ||
                    Date.parse(b.metadata.createdAt) - Date.parse(a.metadata.createdAt)
                );
            }
            return Date.parse(b.metadata.createdAt) - Date.parse(a.metadata.createdAt);
        });

        rebuildTagFilterBar(allPrompts);

        const query = activeSearchQuery.toLowerCase();
        const prompts = allPrompts.filter((p) => {
            const matchesSearch =
                !query ||
                p.title.toLowerCase().includes(query) ||
                p.content.toLowerCase().includes(query) ||
                p.metadata.model.toLowerCase().includes(query) ||
                p.tags.some((t) => t.toLowerCase().includes(query));
            const matchesTag = !activeTagFilter || p.tags.includes(activeTagFilter);
            return matchesSearch && matchesTag;
        });

        const togglePromptPin = (prompt) => {
            const promptsToUpdate = getPrompts();
            const pinnedCount = promptsToUpdate.filter((item) => item.pinned).length;
            if (!prompt.pinned && pinnedCount >= MAX_PINNED_PROMPTS) {
                window.alert(`You can pin up to ${MAX_PINNED_PROMPTS} prompts.`);
                return;
            }
            const updated = promptsToUpdate.map((item) =>
                item.id === prompt.id
                    ? { ...item, pinned: !item.pinned, metadata: updateTimestamps(item.metadata) }
                    : item
            );
            if (savePrompts(updated)) renderPrompts();
        };

        promptList.innerHTML = "";
        if (prompts.length === 0) {
            const emptyState = document.createElement("p");
            emptyState.className = "prompt-list-empty";
            emptyState.textContent = allPrompts.length === 0
                ? "No prompts yet. Add your first prompt above."
                : "No prompts match your search or filter.";
            promptList.appendChild(emptyState);
            return;
        }

        prompts.forEach((prompt) => {
            const promptId = String(prompt.id);
            const card = document.createElement("article");
            card.className = "prompt-card";
            card.dataset.promptId = promptId;

            // ── Title row ──────────────────────────────────────────
            const titleRow = document.createElement("div");
            titleRow.className = "prompt-header";
            const title = document.createElement("h3");
            title.textContent = prompt.title;
            titleRow.appendChild(title);
            if (prompt.pinned) {
                const badge = document.createElement("span");
                badge.className = "pin-badge";
                badge.textContent = "Pinned";
                titleRow.appendChild(badge);
            }
            const pinButton = document.createElement("button");
            pinButton.type = "button";
            pinButton.className = `pin-icon-button${prompt.pinned ? " is-pinned" : ""}`;
            pinButton.textContent = "📌";
            pinButton.title = prompt.pinned ? "Unpin prompt" : "Pin prompt";
            pinButton.setAttribute("aria-label", prompt.pinned ? "Unpin prompt" : "Pin prompt");
            pinButton.setAttribute("aria-pressed", String(prompt.pinned));
            pinButton.addEventListener("click", () => togglePromptPin(prompt));
            titleRow.appendChild(pinButton);

            // ── Tags row ────────────────────────────────────────────
            const tagsRow = document.createElement("div");
            tagsRow.className = "card-tags";
            prompt.tags.forEach((tag) => {
                const pill = document.createElement("button");
                pill.type = "button";
                pill.className = `card-tag${activeTagFilter === tag ? " is-active" : ""}`;
                pill.textContent = tag;
                pill.title = `Filter by "${tag}"`;
                pill.addEventListener("click", () => {
                    activeTagFilter = activeTagFilter === tag ? "" : tag;
                    renderPrompts();
                });
                tagsRow.appendChild(pill);
            });

            // ── Card view (hidden during editing) ──────────────────
            const cardView = document.createElement("div");
            cardView.className = "card-view";

            const preview = document.createElement("p");
            preview.textContent = previewText(prompt.content);

            const metadata = document.createElement("section");
            metadata.className = "metadata";
            const modelLine = document.createElement("div");
            const modelLabel = document.createElement("strong");
            modelLabel.textContent = "Model:";
            modelLine.append(modelLabel, ` ${prompt.metadata.model}`);

            const createdLine = document.createElement("div");
            const createdLabel = document.createElement("strong");
            createdLabel.textContent = "Created:";
            createdLine.append(createdLabel, ` ${toReadableDate(prompt.metadata.createdAt)}`);

            const updatedLine = document.createElement("div");
            const updatedLabel = document.createElement("strong");
            updatedLabel.textContent = "Updated:";
            updatedLine.append(updatedLabel, ` ${toReadableDate(prompt.metadata.updatedAt)}`);

            const tokenLine = document.createElement("div");
            const tokenLabel = document.createElement("strong");
            tokenLabel.textContent = "Tokens:";
            const confidence = document.createElement("span");
            confidence.className = `token-confidence ${prompt.metadata.tokenEstimate.confidence}`;
            confidence.textContent = ` (${prompt.metadata.tokenEstimate.confidence})`;
            tokenLine.append(
                tokenLabel,
                ` ${prompt.metadata.tokenEstimate.min}-${prompt.metadata.tokenEstimate.max}`,
                confidence
            );

            const useLine = document.createElement("div");
            const useLabel = document.createElement("strong");
            useLabel.textContent = "Used:";
            useLine.append(useLabel, ` ${prompt.useCount} time${prompt.useCount === 1 ? "" : "s"}`);

            metadata.append(modelLine, createdLine, updatedLine, tokenLine, useLine);

            const rating = document.createElement("div");
            rating.className = "rating";
            for (let stars = 1; stars <= 5; stars += 1) {
                const star = document.createElement("button");
                star.type = "button";
                star.className = `star-button${stars <= prompt.rating ? " is-active" : ""}`;
                star.setAttribute("aria-label", `Rate ${stars} out of 5`);
                star.textContent = "★";
                star.addEventListener("click", () => {
                    try {
                        const updated = getPrompts().map((item) =>
                            item.id === prompt.id
                                ? { ...item, rating: stars, metadata: updateTimestamps(item.metadata) }
                                : item
                        );
                        if (savePrompts(updated)) renderPrompts();
                    } catch (error) {
                        window.alert(error.message || "Unable to update rating metadata.");
                    }
                });
                rating.appendChild(star);
            }

            cardView.append(preview, metadata, rating);

            // ── Inline edit form ────────────────────────────────────
            const editForm = buildInlineEditForm(
                prompt,
                (newTitle, newModel, newContent, newTags) => {
                    try {
                        const prompts = getPrompts();
                        const historyEntry = {
                            title: prompt.title,
                            model: prompt.metadata.model,
                            content: prompt.content,
                            tags: prompt.tags,
                            savedAt: Date.now(),
                        };
                        const newHistory = [historyEntry, ...(prompt.history || [])].slice(0, 10);
                        const updated = prompts.map((item) =>
                            item.id === prompt.id
                                ? {
                                      ...item,
                                      title: newTitle,
                                      content: newContent,
                                      tags: newTags,
                                      history: newHistory,
                                      metadata: {
                                          ...updateTimestamps(item.metadata),
                                          model: newModel,
                                          tokenEstimate: estimateTokens(newContent, looksLikeCode(newContent)),
                                      },
                                  }
                                : item
                        );
                        if (savePrompts(updated)) renderPrompts();
                    } catch (error) {
                        window.alert(error.message || "Unable to save edit.");
                    }
                },
                () => renderPrompts()
            );

            // ── Notes section ───────────────────────────────────────
            const notesSection = document.createElement("section");
            notesSection.className = "notes-section";
            notesSection.dataset.promptId = promptId;

            const notesTitle = document.createElement("h4");
            notesTitle.textContent = "Notes";

            const notes = getPromptNotes(promptId);
            const notesList = document.createElement("div");
            notesList.className = "notes-list";

            if (notes.length === 0) {
                const empty = document.createElement("p");
                empty.className = "notes-empty";
                empty.textContent = "No notes yet";
                notesList.appendChild(empty);
            } else {
                notes.forEach((note) => {
                    const noteItem = document.createElement("article");
                    noteItem.className = "note-item";
                    noteItem.dataset.noteId = String(note.id);

                    const noteInput = document.createElement("textarea");
                    noteInput.className = "note-input";
                    noteInput.value = note.content;
                    noteInput.readOnly = true;
                    noteInput.rows = 2;

                    const noteActions = document.createElement("div");
                    noteActions.className = "note-actions";

                    const editButton = document.createElement("button");
                    editButton.type = "button";
                    editButton.className = "note-btn note-edit";
                    editButton.dataset.action = "edit-note";
                    editButton.textContent = "Edit";

                    const saveButton = document.createElement("button");
                    saveButton.type = "button";
                    saveButton.className = "note-btn note-save hidden";
                    saveButton.dataset.action = "save-note";
                    saveButton.textContent = "Save";

                    const deleteNoteButton = document.createElement("button");
                    deleteNoteButton.type = "button";
                    deleteNoteButton.className = "note-btn note-delete";
                    deleteNoteButton.dataset.action = "delete-note";
                    deleteNoteButton.textContent = "Delete";

                    const status = document.createElement("span");
                    status.className = "note-status";
                    status.setAttribute("aria-live", "polite");

                    noteActions.append(editButton, saveButton, deleteNoteButton, status);
                    noteItem.append(noteInput, noteActions);
                    notesList.appendChild(noteItem);
                });
            }

            const addRow = document.createElement("div");
            addRow.className = "note-add";

            const addInput = document.createElement("textarea");
            addInput.className = "new-note-input";
            addInput.rows = 2;
            addInput.placeholder = "Add a note...";

            const addButton = document.createElement("button");
            addButton.type = "button";
            addButton.className = "note-btn note-add-btn";
            addButton.dataset.action = "add-note";
            addButton.textContent = "Add";

            addRow.append(addInput, addButton);
            notesSection.append(notesTitle, notesList, addRow);

            // ── History panel ───────────────────────────────────────
            const historyPanel = buildHistoryPanel(prompt);
            const historyCount = prompt.history ? prompt.history.length : 0;

            // ── Prompt actions ──────────────────────────────────────
            const copyButton = document.createElement("button");
            copyButton.type = "button";
            copyButton.className = "prompt-action-copy";
            copyButton.textContent = "Copy";
            copyButton.addEventListener("click", () => {
                copyToClipboard(prompt.content).then(() => {
                    copyButton.textContent = "✓ Copied";
                    setTimeout(() => { copyButton.textContent = "Copy"; }, 1500);
                    const updatedPrompts = getPrompts().map((item) =>
                        item.id === prompt.id ? { ...item, useCount: (item.useCount || 0) + 1 } : item
                    );
                    savePrompts(updatedPrompts);
                    const newCount = (prompt.useCount || 0) + 1;
                    useLine.replaceChildren();
                    const ul2 = document.createElement("strong");
                    ul2.textContent = "Used:";
                    useLine.append(ul2, ` ${newCount} time${newCount === 1 ? "" : "s"}`);
                    prompt.useCount = newCount;
                }).catch(() => { window.alert("Unable to copy to clipboard."); });
            });

            const dupButton = document.createElement("button");
            dupButton.type = "button";
            dupButton.textContent = "Duplicate";
            dupButton.addEventListener("click", () => {
                const allP = getPrompts();
                allP.unshift({
                    ...prompt,
                    id: Date.now(),
                    title: `${prompt.title} (Copy)`,
                    pinned: false,
                    useCount: 0,
                    history: [],
                    metadata: trackModel(prompt.metadata.model, prompt.content),
                });
                if (savePrompts(allP)) renderPrompts();
            });

            const editToggleButton = document.createElement("button");
            editToggleButton.type = "button";
            editToggleButton.textContent = "Edit";
            editToggleButton.addEventListener("click", () => {
                const isEditing = !editForm.classList.contains("hidden");
                if (isEditing) {
                    editForm.classList.add("hidden");
                    cardView.classList.remove("hidden");
                    editToggleButton.textContent = "Edit";
                } else {
                    editForm.classList.remove("hidden");
                    cardView.classList.add("hidden");
                    editToggleButton.textContent = "Cancel";
                }
            });

            const historyButton = document.createElement("button");
            historyButton.type = "button";
            historyButton.textContent = historyCount > 0 ? `History (${historyCount})` : "History";
            historyButton.addEventListener("click", () => { historyPanel.classList.toggle("hidden"); });

            const deleteButton = document.createElement("button");
            deleteButton.type = "button";
            deleteButton.className = "prompt-action-danger";
            deleteButton.textContent = "Delete";
            deleteButton.addEventListener("click", () => {
                if (!window.confirm(`Delete "${prompt.title}"?`)) return;
                const updated = getPrompts().filter((item) => item.id !== prompt.id);
                if (savePrompts(updated)) {
                    deletePromptNotes(promptId);
                    renderPrompts();
                }
            });

            const promptActions = document.createElement("div");
            promptActions.className = "prompt-actions";
            promptActions.append(copyButton, dupButton, editToggleButton, historyButton, deleteButton);

            card.append(titleRow, tagsRow, cardView, editForm, notesSection, historyPanel, promptActions);
            promptList.appendChild(card);
        });
    } catch (error) {
        window.alert(error.message || "Unable to render prompts.");
        console.error("Render failure", error);
    }
    renderSidebarStats();
}


form.addEventListener("submit", (event) => {
    event.preventDefault();


    try {
        const title = titleInput.value.trim();
        const model = validateModelName(modelInput.value);
        const content = contentInput.value.trim();
        const tags = tagsInput ? parseTags(tagsInput.value) : [];
        if (!title || !content) return;


        const prompts = getPrompts();
        prompts.unshift({
            id: Date.now(),
            title,
            content,
            pinned: false,
            rating: 0,
            tags,
            useCount: 0,
            history: [],
            metadata: trackModel(model, content),
        });
        if (savePrompts(prompts)) {
            form.reset();
            if (liveCounter) liveCounter.textContent = "0 chars · ~0 tokens";
            renderPrompts();
        }
    } catch (error) {
        window.alert(error.message || "Unable to save prompt.");
    }
});


if (ratingSort) {
    ratingSort.addEventListener("change", renderPrompts);
}
if (themeToggleButton) {
    themeToggleButton.addEventListener("click", () => {
        const currentTheme = document.body.getAttribute("data-theme") === "light" ? "light" : "dark";
        const nextTheme = currentTheme === "light" ? "dark" : "light";
        localStorage.setItem(THEME_STORAGE_KEY, nextTheme);
        applyTheme(nextTheme);
    });
}
if (exportPromptsButton) {
    exportPromptsButton.addEventListener("click", exportPrompts);
}
if (importPromptsButton && importFileInput) {
    importPromptsButton.addEventListener("click", () => {
        importFileInput.value = "";
        importFileInput.click();
    });


    importFileInput.addEventListener("change", async () => {
        const file = importFileInput.files && importFileInput.files[0];
        try {
            await importPrompts(file);
        } catch (error) {
            window.alert(error.message || "Import failed.");
        } finally {
            importFileInput.value = "";
        }
    });
}


promptList.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-action]");
    if (!button) return;


    const section = button.closest(".notes-section");
    if (!section) return;


    const promptId = section.dataset.promptId;
    if (!promptId) return;


    if (button.dataset.action === "add-note") {
        const input = section.querySelector(".new-note-input");
        const text = input ? input.value.trim() : "";
        if (!text) return;


        const notes = getPromptNotes(promptId);
        notes.unshift({
            id: `note-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`,
            content: text,
            createdAt: Date.now(),
            updatedAt: Date.now(),
        });


        if (setPromptNotes(promptId, notes)) {
            renderPrompts();
        }
        return;
    }


    const noteItem = button.closest(".note-item");
    if (!noteItem) return;
    const noteId = noteItem.dataset.noteId;
    if (!noteId) return;


    const noteInput = noteItem.querySelector(".note-input");
    const editButton = noteItem.querySelector('[data-action="edit-note"]');
    const saveButton = noteItem.querySelector('[data-action="save-note"]');
    const status = noteItem.querySelector(".note-status");
    if (!noteInput || !editButton || !saveButton || !status) return;


    if (button.dataset.action === "edit-note") {
        noteInput.readOnly = false;
        noteInput.focus();
        noteItem.classList.add("is-editing");
        editButton.classList.add("hidden");
        saveButton.classList.remove("hidden");
        return;
    }


    if (button.dataset.action === "save-note") {
        const text = noteInput.value.trim();
        if (!text) return;


        const notes = getPromptNotes(promptId).map((note) =>
            String(note.id) === noteId ? { ...note, content: text, updatedAt: Date.now() } : note
        );


        if (setPromptNotes(promptId, notes)) {
            noteInput.readOnly = true;
            noteItem.classList.remove("is-editing");
            editButton.classList.remove("hidden");
            saveButton.classList.add("hidden");
            status.textContent = "Saved";
            status.classList.add("is-visible");
            setTimeout(() => status.classList.remove("is-visible"), 900);
        }
        return;
    }


    if (button.dataset.action === "delete-note") {
        if (!window.confirm("Delete this note?")) return;
        const notes = getPromptNotes(promptId).filter((note) => String(note.id) !== noteId);
        if (setPromptNotes(promptId, notes)) {
            renderPrompts();
        }
    }
});


initializeTheme();
renderSidebarStats();
renderPrompts();


// ── Search ────────────────────────────────────────────────────────────────
if (searchInput) {
    searchInput.addEventListener("input", () => {
        activeSearchQuery = searchInput.value.trim();
        renderPrompts();
    });
}


// ── Live counter ──────────────────────────────────────────────────────────
if (contentInput && liveCounter) {
    contentInput.addEventListener("input", () => {
        const text = contentInput.value;
        if (text.length === 0) {
            liveCounter.textContent = "0 chars · ~0 tokens";
            return;
        }
        const est = estimateTokens(text, looksLikeCode(text));
        liveCounter.textContent = `${text.length} chars · ~${est.min}–${est.max} tokens`;
    });
}


// ── Templates ─────────────────────────────────────────────────────────────
if (templatesBtn && templatesPanel) {
    // Default (null) option at the top
    const defaultItem = document.createElement("div");
    defaultItem.className = "template-item template-item-default";
    const defaultStrong = document.createElement("strong");
    defaultStrong.textContent = "Start from scratch";
    const defaultSpan = document.createElement("span");
    defaultSpan.textContent = "Clear the form and write your own";
    defaultItem.append(defaultStrong, defaultSpan);
    defaultItem.addEventListener("click", () => {
        form.reset();
        if (liveCounter) liveCounter.textContent = "0 chars · ~0 tokens";
        templatesPanel.classList.add("hidden");
        templatesBtn.setAttribute("aria-expanded", "false");
        titleInput.focus();
    });
    templatesPanel.appendChild(defaultItem);

    // Divider
    const divider = document.createElement("div");
    divider.className = "template-divider";
    divider.textContent = "Templates";
    templatesPanel.appendChild(divider);

    TEMPLATES.forEach((tpl) => {
        const item = document.createElement("button");
        item.type = "button";
        item.className = "template-item";
        const strong = document.createElement("strong");
        strong.textContent = tpl.title;
        const span = document.createElement("span");
        span.textContent = tpl.tags.join(", ");
        item.append(strong, span);
        item.addEventListener("click", () => {
            titleInput.value = tpl.title;
            modelInput.value = tpl.model;
            contentInput.value = tpl.content;
            if (tagsInput) tagsInput.value = tpl.tags.join(", ");
            contentInput.dispatchEvent(new Event("input"));
            templatesPanel.classList.add("hidden");
            templatesBtn.setAttribute("aria-expanded", "false");
            titleInput.focus();
        });
        templatesPanel.appendChild(item);
    });

    templatesBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        const isHidden = templatesPanel.classList.contains("hidden");
        templatesPanel.classList.toggle("hidden");
        templatesBtn.setAttribute("aria-expanded", String(isHidden));
    });

    document.addEventListener("click", (e) => {
        if (!templatesPanel.contains(e.target) && e.target !== templatesBtn) {
            templatesPanel.classList.add("hidden");
            templatesBtn.setAttribute("aria-expanded", "false");
        }
    });
}