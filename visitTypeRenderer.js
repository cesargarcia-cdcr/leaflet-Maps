import { renderAsync } from "https://cdn.jsdelivr.net/npm/docx-preview@0.4.1/+esm";

async function getVisitTypeDirectory() {
    const root = await navigator.storage.getDirectory();
    const powerAppData = await root.getDirectoryHandle("powerAppData");
    return await powerAppData.getDirectoryHandle("Visit type");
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

    // Optional fallback if .docx files are placed inside a subfolder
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

export async function renderOpfsVisitTypeSections(containerId = "content-area") {
    const container = document.getElementById(containerId);
    if (!container) return;

    const visitTypeDir = await getVisitTypeDirectory();
    const docxEntries = await collectDocxFiles(visitTypeDir);

    container.className = "";
    container.replaceChildren();

    if (docxEntries.length === 0) {
        container.innerHTML = `<div class="msg-box info-msg">No .docx visit type files found in Visit type folder.</div>`;
        return;
    }

    for (const item of docxEntries) {
        const file = await item.handle.getFile();
        const arrayBuffer = await file.arrayBuffer();

        const sectionDiv = document.createElement("div");
        sectionDiv.className = "section-container collapsed";
        sectionDiv.dataset.sourceFile = item.name;

        const headerDiv = document.createElement("div");
        headerDiv.className = "section-header";
        headerDiv.textContent = item.title;
        headerDiv.onclick = () => sectionDiv.classList.toggle("collapsed");

        const bodyWrap = document.createElement("div");
        bodyWrap.className = "epic-guide-table-wrap vt-docx-wrap";

        const viewerHost = document.createElement("div");
        viewerHost.className = "vt-docx-host";
        bodyWrap.appendChild(viewerHost);

        sectionDiv.appendChild(headerDiv);
        sectionDiv.appendChild(bodyWrap);
        container.appendChild(sectionDiv);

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
}
