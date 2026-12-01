import { renderAsync } from "https://cdn.jsdelivr.net/npm/docx-preview@0.4.1/+esm";

async function getVisitTypeDirectory() {
    const root = await navigator.storage.getDirectory();
    const powerAppData = await root.getDirectoryHandle("powerAppData");
    return await powerAppData.getDirectoryHandle("Visit Type");
}

async function collectDocxFiles(dirHandle) {
    const files = [];

    for await (const [name, handle] of dirHandle.entries()) {
        if (handle.kind === "file" && /\.docx$/i.test(name)) {
            files.push({
                name,
                title: name.replace(/\.docx$/i, "").replace(/[-_]+/g, " ").trim(),
                handle
            });
        }
    }

    if (files.length === 0) {
        try {
            const subDir = await dirHandle.getDirectoryHandle("docx");
            for await (const [name, handle] of subDir.entries()) {
                if (handle.kind === "file" && /\.docx$/i.test(name)) {
                    files.push({
                        name,
                        title: name.replace(/\.docx$/i, "").replace(/[-_]+/g, " ").trim(),
                        handle
                    });
                }
            }
        } catch {
            // No "docx" subdirectory
        }
    }

    files.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" }));
    return files;
}

function getRowFilterText(row, docTitle) {
    return `${docTitle} ${row.textContent || ""}`.toLowerCase().replace(/\s+/g, " ").trim();
}

function isTargetEpicVisitTable(table) {
    const rows = Array.from(table.querySelectorAll("tr"));
    if (rows.length < 2) return false;

    const secondRowFirstCell = rows[1].querySelector("th, td");
    if (!secondRowFirstCell) return false;

    const normalizedText = (secondRowFirstCell.textContent || "")
        .replace(/\s+/g, " ")
        .trim()
        .toLowerCase();

    return normalizedText.startsWith("epic visit type ");
}

export function applyVisitTypeTableFilter(query = "", containerId = "content-area") {
    const container = document.getElementById(containerId);
    if (!container) return;

    const terms = String(query || "")
        .toLowerCase()
        .trim()
        .split(/\s+/)
        .filter(Boolean);

    let totalMatches = 0;

    container.querySelectorAll(".vt-docx-block").forEach(block => {
        const docTitle = block.dataset.docTitle || "";
        let blockMatches = 0;

        block.querySelectorAll("table").forEach(table => {
            if (!isTargetEpicVisitTable(table)) {
                table.style.display = "none";
                return;
            }

            const rows = Array.from(table.querySelectorAll("tr"));
            const titleRow = rows[0];
            const searchableRows = rows.slice(1);
            let tableMatches = 0;

            for (const row of searchableRows) {
                const matches = !terms.length || terms.every(t => getRowFilterText(row, docTitle).includes(t));
                row.style.display = matches ? "" : "none";
                if (matches) tableMatches += 1;
            }

            const showTable = !terms.length || tableMatches > 0;
            if (titleRow) {
                titleRow.style.display = showTable ? "" : "none";
            }
            table.style.display = showTable ? "" : "none";

            if (showTable) {
                blockMatches += !terms.length ? searchableRows.length : tableMatches;
            }
        });

        block.style.display = (!terms.length || blockMatches > 0) ? "" : "none";
        totalMatches += blockMatches;
    });

    let emptyMsg = container.querySelector(".vt-filter-empty");
    if (terms.length && totalMatches === 0) {
        if (!emptyMsg) {
            emptyMsg = document.createElement("div");
            emptyMsg.className = "msg-box info-msg vt-filter-empty";
            container.appendChild(emptyMsg);
        }
        emptyMsg.textContent = `No matching visit types found for "${query.trim()}".`;
        emptyMsg.style.display = "";
    } else if (emptyMsg) {
        emptyMsg.style.display = "none";
    }
}

function bindSearchInput(containerId = "content-area") {
    const searchInput = document.getElementById("live-search-input");
    if (!searchInput) return;

    if (!searchInput.dataset.vtFilterBound) {
        searchInput.dataset.vtFilterBound = "true";
        searchInput.addEventListener("input", () => {
            applyVisitTypeTableFilter(searchInput.value, containerId);
        });
    }

    window.filterVisitTypeTables = (val) => applyVisitTypeTableFilter(val, containerId);
}

export async function renderOpfsVisitTypeSections(containerId = "content-area") {
    const container = document.getElementById(containerId);
    if (!container) return;

    const visitTypeDir = await getVisitTypeDirectory();
    const docxEntries = await collectDocxFiles(visitTypeDir);

    container.className = "vt-docx-list";
    container.replaceChildren();

    if (docxEntries.length === 0) {
        container.innerHTML = `<div class="msg-box info-msg">No .docx visit type files found in Visit type folder.</div>`;
        return;
    }

    for (const item of docxEntries) {
        const file = await item.handle.getFile();
        const arrayBuffer = await file.arrayBuffer();

        const docBlock = document.createElement("div");
        docBlock.className = "vt-docx-block";
        docBlock.dataset.sourceFile = item.name;
        docBlock.dataset.docTitle = item.title;

        const docHeading = document.createElement("div");
        docHeading.className = "vt-docx-title";
        docHeading.textContent = item.title;

        const bodyWrap = document.createElement("div");
        bodyWrap.className = "epic-guide-table-wrap vt-docx-wrap";

        const viewerHost = document.createElement("div");
        viewerHost.className = "vt-docx-host";
        bodyWrap.appendChild(viewerHost);

        docBlock.appendChild(docHeading);
        docBlock.appendChild(bodyWrap);
        container.appendChild(docBlock);

        await renderAsync(arrayBuffer, viewerHost, null, {
            className: "vt-docx",
            inWrapper: true,
            ignoreWidth: false,
            ignoreHeight: false,
            ignoreFonts: false,
            breakPages: true,
            renderHeaders: true,
            renderFooters: true,
            renderFootnotes: true,
            renderEndnotes: true,
            useBase64URL: true
        });
    }

    bindSearchInput(containerId);
    const currentQuery = document.getElementById("live-search-input")?.value || "";
    if (currentQuery.trim()) {
        applyVisitTypeTableFilter(currentQuery, containerId);
    }
}
