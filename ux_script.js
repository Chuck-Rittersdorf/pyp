// ux_script.js
// Manages UI chrome interactions: collapsible Part Mixer drawer,
// keyboard shortcuts modal, toast notifications, and drag-and-drop zone.

(function () {
    const PYP_UX = {
        showToast(message, type = 'info', durationMs = 2600) {
            const container = document.getElementById('toastContainer');
            if (!container) return;

            const toast = document.createElement('div');
            toast.className = `toast-item toast-${type}`;
            toast.textContent = message;
            container.appendChild(toast);

            requestAnimationFrame(() => toast.classList.add('visible'));

            window.setTimeout(() => {
                toast.classList.remove('visible');
                window.setTimeout(() => toast.remove(), 220);
            }, durationMs);
        },

        setMixerExpanded(expanded) {
            const drawer = document.getElementById('partControlsBar');
            const btn = document.getElementById('togglePartControlsButton');
            if (!drawer || !btn) return;
            drawer.classList.toggle('minimized', !expanded);
            btn.setAttribute('aria-expanded', String(expanded));
        },

        initDropZone(onFileDropped, options = {}) {
            const workspace = document.getElementById('scoreWorkspace');
            const overlay = document.getElementById('dropOverlay');
            if (!workspace || !overlay) return;

            let dragCounter = 0;

            const isFileDrag = (e) => {
                if (!e.dataTransfer || !e.dataTransfer.types) return false;
                return Array.from(e.dataTransfer.types).includes('Files');
            };

            window.addEventListener('dragenter', (e) => {
                if (!isFileDrag(e)) return;
                e.preventDefault();
                dragCounter++;
                overlay.hidden = false;
            });

            window.addEventListener('dragover', (e) => {
                if (!isFileDrag(e)) return;
                e.preventDefault();
                e.dataTransfer.dropEffect = 'copy';
            });

            window.addEventListener('dragleave', (e) => {
                if (!isFileDrag(e)) return;
                e.preventDefault();
                dragCounter = Math.max(0, dragCounter - 1);
                if (dragCounter === 0) {
                    overlay.hidden = true;
                }
            });

            const readEntryFiles = (entry, rootFolder = '', scanState = null) => {
                return new Promise((resolve) => {
                    if (!entry || (scanState && scanState.isCancelled && scanState.isCancelled())) {
                        resolve([]);
                        return;
                    }
                    if (entry.isFile) {
                        entry.file((file) => {
                            const relPath = rootFolder
                                ? `${rootFolder}/${file.name}`
                                : (entry.fullPath ? entry.fullPath.replace(/^\/+/, '') : file.name);
                            if (scanState) {
                                scanState.scannedCount++;
                                const now = performance.now();
                                if (scanState.onProgress && (now - scanState.lastReport > 45 || scanState.scannedCount === 1)) {
                                    scanState.lastReport = now;
                                    scanState.onProgress(scanState.scannedCount, file.name);
                                }
                            }
                            resolve([{ file, relPath, folderName: rootFolder.split('/')[0] || '' }]);
                        }, () => resolve([]));
                        return;
                    }
                    if (entry.isDirectory) {
                        const dirReader = entry.createReader();
                        const allChildren = [];
                        const nextFolder = rootFolder ? `${rootFolder}/${entry.name}` : entry.name;
                        const readBatch = () => {
                            if (scanState && scanState.isCancelled && scanState.isCancelled()) {
                                resolve([]);
                                return;
                            }
                            dirReader.readEntries(async (batch) => {
                                if (!batch || batch.length === 0) {
                                    const nested = [];
                                    for (const child of allChildren) {
                                        if (scanState && scanState.isCancelled && scanState.isCancelled()) break;
                                        const subFiles = await readEntryFiles(child, nextFolder, scanState);
                                        nested.push(...subFiles);
                                    }
                                    resolve(nested);
                                } else {
                                    allChildren.push(...batch);
                                    readBatch();
                                }
                            }, () => resolve([]));
                        };
                        readBatch();
                        return;
                    }
                    resolve([]);
                });
            };

            window.addEventListener('drop', async (e) => {
                if (!isFileDrag(e)) return;
                e.preventDefault();
                dragCounter = 0;
                overlay.hidden = true;

                if (typeof onFileDropped !== 'function') return;

                // Support dropping folders or multiple files via webkitGetAsEntry when available
                const dtItems = e.dataTransfer.items ? Array.from(e.dataTransfer.items) : [];
                const entries = dtItems
                    .filter((item) => item.kind === 'file' && typeof item.webkitGetAsEntry === 'function')
                    .map((item) => item.webkitGetAsEntry())
                    .filter(Boolean);

                if (entries.length > 0 && (entries.length > 1 || entries.some((en) => en.isDirectory))) {
                    const droppedFolder = entries.some((en) => en.isDirectory);
                    const scanState = {
                        scannedCount: 0,
                        lastReport: 0,
                        onProgress: typeof options.onScanProgress === 'function' ? options.onScanProgress : null,
                        isCancelled: typeof options.isScanCancelled === 'function' ? options.isScanCancelled : null,
                    };
                    if (droppedFolder && typeof options.onScanStart === 'function') {
                        options.onScanStart(entries.find((en) => en.isDirectory)?.name || '');
                    }
                    const collected = [];
                    for (const entry of entries) {
                        if (scanState.isCancelled && scanState.isCancelled()) break;
                        const items = await readEntryFiles(entry, '', scanState);
                        collected.push(...items);
                    }
                    if (scanState.isCancelled && scanState.isCancelled()) {
                        if (typeof options.onScanEnd === 'function') options.onScanEnd(true);
                        return;
                    }
                    if (collected.length > 0) {
                        onFileDropped(collected, { isBatch: true, isFolder: droppedFolder });
                        return;
                    }
                    if (typeof options.onScanEnd === 'function') options.onScanEnd(false);
                }

                const files = e.dataTransfer.files ? Array.from(e.dataTransfer.files) : [];
                if (files.length > 1) {
                    const collected = files.map((file) => ({
                        file,
                        relPath: file.webkitRelativePath || file.name,
                        folderName: '',
                    }));
                    onFileDropped(collected, { isBatch: true, isFolder: false });
                } else if (files.length === 1) {
                    onFileDropped(files[0], { isBatch: false, isFolder: false });
                }
            });
        }
    };

    window.PYP_UX = PYP_UX;

    document.addEventListener('DOMContentLoaded', () => {
        // Collapsible Part Mixer toggle
        const toggleMixerBtn = document.getElementById('togglePartControlsButton');
        const mixerDrawer = document.getElementById('partControlsBar');

        if (toggleMixerBtn && mixerDrawer) {
            toggleMixerBtn.addEventListener('click', () => {
                const isCollapsed = mixerDrawer.classList.contains('minimized');
                PYP_UX.setMixerExpanded(isCollapsed);
            });
        }

        // Keyboard shortcuts modal
        const helpBtn = document.getElementById('shortcutsHelpBtn');
        const modal = document.getElementById('shortcutsModal');
        const closeBtn = document.getElementById('closeShortcutsBtn');

        const openModal = () => {
            if (modal) modal.hidden = false;
        };
        const closeModal = () => {
            if (modal) modal.hidden = true;
        };

        if (helpBtn) helpBtn.addEventListener('click', openModal);
        if (closeBtn) closeBtn.addEventListener('click', closeModal);
        if (modal) {
            modal.addEventListener('click', (e) => {
                if (e.target === modal) closeModal();
            });
        }

        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && modal && !modal.hidden) {
                closeModal();
            } else if (e.key === '?' && !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) {
                e.preventDefault();
                if (modal) modal.hidden = !modal.hidden;
            }
        });
    });
})();
