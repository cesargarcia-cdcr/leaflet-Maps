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

export function applyVisitTypeTableFilter(query = "", containerId = "content-area") {
    const container = document.getElementById(containerId);
    if (!container) return;

    const terms = String(query || "")
        .toLowerCase()
        .trim()
        .split(/\s+/)
        .filter(Boolean);

    const blocks = container.querySelectorAll(".vt-docx-block");
    let totalVisibleRows = 0;

    blocks.forEach(block => {
        const docTitle = block.dataset.docTitle || "";
        const tables = block.querySelectorAll("table");
        let blockVisibleRows = 0;

        tables.forEach(table => {
            const rows = Array.from(table.querySelectorAll("tr"));
            let tableMatches = 0;

            rows.forEach((row, index) => {
                const isHeaderRow = Boolean(row.closest("thead")) || (index === 0 && row.querySelectorAll("th").length > 0);
                if (isHeaderRow) {
                    row.style.display = "";
                    return;
                }

                const haystack = getRowFilterText(row, docTitle);
                const matches = terms.every(term => haystack.includes(term));

                row.style.display = matches ? "" : "none";
                if (matches) {
                    tableMatches += 1;
                }
            });

            const showTable = terms.length === 0 || tableMatches > 0;
            table.style.display = showTable ? "" : "none";
            if (showTable) {
                blockVisibleRows += tableMatches;
            }
        });

        // Show block if no filter is active or at least one table row matches
        const showBlock = terms.length === 0 || blockVisibleRows > 0;
        block.style.display = showBlock ? "" : "none";
        totalVisibleRows += blockVisibleRows;
    });

    let emptyMsg = container.querySelector(".vt-filter-empty");
    if (terms.length > 0 && totalVisibleRows === 0) {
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
