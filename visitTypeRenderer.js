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
                handle,
                dirHandle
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
                        handle,
                        dirHandle: subDir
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

async function collectTableXmlFiles(dirHandle) {
    const files = [];

    for await (const [name, handle] of dirHandle.entries()) {
        const match = name.match(/^tableXml(\d+)\.txt$/i);
        if (handle.kind === "file" && match) {
            files.push({ name, number: Number(match[1]), handle });
        }
    }

    return files.sort((a, b) => a.number - b.number || a.name.localeCompare(b.name));
}

function normalizeTableText(text) {
    return String(text || "").toLowerCase().replace(/\s+/g, "");
}

async function getTableXmlText(fileHandle) {
    const xmlText = await (await fileHandle.getFile()).text();
    const parser = new DOMParser();
    let xmlDocument = parser.parseFromString(xmlText, "application/xml");
    if (xmlDocument.querySelector("parsererror")) {
        const namespaces = `xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"
            xmlns:w14="http://schemas.microsoft.com/office/word/2010/wordml"
            xmlns:w15="http://schemas.microsoft.com/office/word/2012/wordml"
            xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006"`;
        const fragment = xmlText.replace(/^\s*<\?xml[^?]*\?>/, "");
        xmlDocument = parser.parseFromString(`<root ${namespaces}>${fragment}</root>`, "application/xml");
    }
    if (xmlDocument.querySelector("parsererror")) {
        throw new Error("The file is not well-formed XML.");
    }

    const elements = [xmlDocument.documentElement, ...xmlDocument.getElementsByTagName("*")];
    const tableElement = elements.find(element => element.localName === "tbl");
    if (!tableElement) {
        throw new Error("The XML file does not contain a Word table.");
    }

    const cellElements = Array.from(tableElement.getElementsByTagName("*"))
        .filter(element => element.localName === "tc");
    const tableText = cellElements.map(cell => Array.from(cell.getElementsByTagName("*"))
        .filter(element => element.localName === "t")
        .map(element => element.textContent || "")
        .join("")).join("");

    if (!normalizeTableText(tableText)) {
        throw new Error("The Word table contains no searchable text.");
    }
    return normalizeTableText(tableText);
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

        block.querySelectorAll(".vt-docx-extracted table").forEach(table => {
            const rows = Array.from(table.querySelectorAll("tr"));
            const searchableRows = rows.slice(1);

            for (const row of searchableRows) {
                const matches = !terms.length || terms.every(t => getRowFilterText(row, docTitle).includes(t));
                row.style.display = matches ? "" : "none";
                if (matches) blockMatches += 1;
            }

            if (rows[0]) rows[0].style.display = "";
            table.style.display = "";
        });

        block.style.display = "";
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
        const tableXmlFiles = await collectTableXmlFiles(item.dirHandle);

        const docBlock = document.createElement("div");
        docBlock.className = "vt-docx-block";
        docBlock.dataset.sourceFile = item.name;
        docBlock.dataset.docTitle = item.title;

        const docHeading = document.createElement("div");
        docHeading.className = "vt-docx-title";
        docHeading.textContent = item.title;

        const tableWrap = document.createElement("div");
        tableWrap.className = "epic-guide-table-wrap vt-docx-wrap";

        const tableHost = document.createElement("div");
        tableHost.className = "vt-docx-host vt-docx-extracted";
        const tableWrapper = document.createElement("div");
        tableWrapper.className = "vt-docx-wrapper";
        const tableSection = document.createElement("section");
        tableSection.className = "vt-docx";
        tableWrapper.appendChild(tableSection);
        tableHost.appendChild(tableWrapper);
        tableWrap.appendChild(tableHost);

        const fullDocument = document.createElement("details");
        fullDocument.className = "vt-docx-details";
        const fullDocumentSummary = document.createElement("summary");
        fullDocumentSummary.textContent = "Show full document";
        fullDocument.appendChild(fullDocumentSummary);

        const fullDocumentWrap = document.createElement("div");
        fullDocumentWrap.className = "epic-guide-table-wrap vt-docx-wrap";
        const viewerHost = document.createElement("div");
        viewerHost.className = "vt-docx-host vt-docx-full";
        fullDocumentWrap.appendChild(viewerHost);
        fullDocument.appendChild(fullDocumentWrap);

        docBlock.appendChild(docHeading);
        docBlock.appendChild(tableWrap);
        docBlock.appendChild(fullDocument);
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

        viewerHost.querySelectorAll("table").forEach(table => {
            table.dataset.vtNormalizedText = normalizeTableText(table.textContent);
        });

        const renderedTables = Array.from(viewerHost.querySelectorAll("table"));
        const usedTables = new Set();
        if (tableXmlFiles.length === 0) {
            const message = document.createElement("div");
            message.className = "msg-box info-msg";
            message.textContent = "No tableXml*.txt files found beside this DOCX.";
            tableSection.appendChild(message);
        }

        for (const tableXmlFile of tableXmlFiles) {
            try {
                const tableText = await getTableXmlText(tableXmlFile.handle);
                const match = renderedTables.find(table =>
                    !usedTables.has(table) && table.dataset.vtNormalizedText === tableText
                );
                if (!match) {
                    throw new Error("No matching rendered DOCX table was found.");
                }
                usedTables.add(match);
                tableSection.appendChild(match.cloneNode(true));
            } catch (error) {
                console.warn(`Could not render ${tableXmlFile.name} for ${item.name}:`, error);
                const message = document.createElement("div");
                message.className = "msg-box info-msg vt-docx-table-error";
                message.textContent = `${tableXmlFile.name}: ${error.message}`;
                tableSection.appendChild(message);
            }
        }
    }

    bindSearchInput(containerId);
    const currentQuery = document.getElementById("live-search-input")?.value || "";
    if (currentQuery.trim()) {
        applyVisitTypeTableFilter(currentQuery, containerId);
    }
}
