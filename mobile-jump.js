// mobile-jump.js
// Non-intrusive mobile Quick Jump navigator for XML Bookmarks / Sections and Loaded Scores.
// Observes authoritative DOM state (#scoreBookmarksList, #scoresFolderSelect, #mobileScoreTitle, body classes)
// so zero pixels of the sheet music are obstructed and both Portrait, Landscape, and Full Screen stay synced.

(() => {
    'use strict';

    let activeTab = 'sections'; // 'sections' | 'scores'
    let sheetOpen = false;
    let lastAutoTabKey = '';

    function getEl(id) {
        return document.getElementById(id);
    }

    function readBookmarksFromDom() {
        const list = getEl('scoreBookmarksList');
        if (!list) return [];
        const btns = Array.from(list.querySelectorAll('.score-bookmark-btn'));
        return btns.map((btn, index) => {
            const nameSpan = btn.firstElementChild;
            const numSpan = btn.querySelector('.score-bookmark-bar-num');
            const name = (nameSpan ? nameSpan.textContent : btn.textContent || '').trim();
            const barLabel = numSpan ? numSpan.textContent.trim() : '';
            const active = btn.classList.contains('active');
            return { index, name, barLabel, active, btn };
        });
    }

    function readLoadedScoresFromDom() {
        const sel = getEl('scoresFolderSelect');
        if (!sel) return { groups: [], flat: [], currentValue: '' };
        const currentValue = sel.value || '';
        const groups = [];
        const flat = [];

        const pushOption = (opt, groupLabel, targetList) => {
            if (!opt || !opt.value) return;
            const item = {
                value: opt.value,
                label: (opt.textContent || '').trim(),
                folder: groupLabel,
                active: opt.value === currentValue,
            };
            targetList.push(item);
            flat.push(item);
        };

        for (const child of Array.from(sel.children)) {
            const tag = (child.tagName || '').toUpperCase();
            if (tag === 'OPTGROUP') {
                const gLabel = child.getAttribute('label') || '';
                const items = [];
                for (const opt of Array.from(child.children)) {
                    if ((opt.tagName || '').toUpperCase() === 'OPTION') {
                        pushOption(opt, gLabel, items);
                    }
                }
                if (items.length > 0) groups.push({ label: gLabel, items });
            } else if (tag === 'OPTION' && child.value) {
                let rootGroup = groups.find((g) => g.label === '');
                if (!rootGroup) {
                    rootGroup = { label: '', items: [] };
                    groups.push(rootGroup);
                }
                pushOption(child, '', rootGroup.items);
            }
        }
        return { groups, flat, currentValue };
    }

    function selectLoadedScoreByValue(val) {
        const sel = getEl('scoresFolderSelect');
        if (!sel || !val) return;
        sel.value = val;
        sel.dispatchEvent(new Event('change', { bubbles: true }));
    }

    function closeOtherMobileSheets() {
        const ctrlSheet = getEl('mobileControlsSheet');
        const partSheet = getEl('mobilePartSheet');
        if (ctrlSheet && !ctrlSheet.hidden) {
            const closeBtn = getEl('closeMobileControlsSheetBtn');
            if (closeBtn) closeBtn.click();
            else ctrlSheet.hidden = true;
        }
        if (partSheet && !partSheet.hidden) {
            const closeBtn = getEl('closeMobilePartSheetBtn');
            if (closeBtn) closeBtn.click();
            else partSheet.hidden = true;
        }
    }

    function openJumpSheet(preferredTab = null) {
        const sheet = getEl('mobileJumpSheet');
        if (!sheet) return;

        const bookmarks = readBookmarksFromDom();
        const scores = readLoadedScoresFromDom();
        const hasBookmarks = bookmarks.length > 0;
        const hasScores = scores.flat.length > 1 || (scores.flat.length === 1 && !document.body.classList.contains('has-score-loaded'));
        if (!hasBookmarks && !hasScores) return;

        closeOtherMobileSheets();
        document.body.classList.remove('mobile-hud-dimmed');

        if (preferredTab === 'sections' && hasBookmarks) {
            activeTab = 'sections';
        } else if (preferredTab === 'scores' && hasScores) {
            activeTab = 'scores';
        } else {
            const autoKey = `${hasBookmarks ? 'B' : ''}|${hasScores ? 'S' : ''}|${scores.currentValue}`;
            if (autoKey !== lastAutoTabKey) {
                lastAutoTabKey = autoKey;
                activeTab = hasBookmarks ? 'sections' : 'scores';
            } else if (activeTab === 'sections' && !hasBookmarks) {
                activeTab = 'scores';
            } else if (activeTab === 'scores' && !hasScores) {
                activeTab = 'sections';
            }
        }

        sheetOpen = true;
        sheet.hidden = false;
        renderJumpSheet();
        syncTriggersUI();
    }

    function closeJumpSheet() {
        const sheet = getEl('mobileJumpSheet');
        sheetOpen = false;
        if (sheet) sheet.hidden = true;
        syncTriggersUI();
    }

    function renderJumpSheet() {
        const titleEl = getEl('mobileJumpSheetTitle');
        const tabsEl = getEl('mobileJumpTabs');
        const tabSec = getEl('mobileJumpTabSections');
        const tabSco = getEl('mobileJumpTabScores');
        const body = getEl('mobileJumpSheetBody');
        if (!body) return;

        const bookmarks = readBookmarksFromDom();
        const scores = readLoadedScoresFromDom();
        const hasBookmarks = bookmarks.length > 0;
        const hasScores = scores.flat.length > 1 || (scores.flat.length === 1 && !document.body.classList.contains('has-score-loaded'));
        const bmHeaderText = getEl('scoreBookmarksLabelText')?.textContent?.trim() || 'Sections';

        if (!hasBookmarks && !hasScores) {
            closeJumpSheet();
            return;
        }
        if (activeTab === 'sections' && !hasBookmarks) activeTab = 'scores';
        if (activeTab === 'scores' && !hasScores) activeTab = 'sections';

        if (tabsEl) {
            const showTabs = hasBookmarks && hasScores;
            tabsEl.hidden = !showTabs;
            if (tabSec) {
                tabSec.textContent = `${bmHeaderText} (${bookmarks.length})`;
                tabSec.classList.toggle('active', activeTab === 'sections');
                tabSec.setAttribute('aria-selected', String(activeTab === 'sections'));
            }
            if (tabSco) {
                tabSco.textContent = `Scores (${scores.flat.length})`;
                tabSco.classList.toggle('active', activeTab === 'scores');
                tabSco.setAttribute('aria-selected', String(activeTab === 'scores'));
            }
        }

        if (titleEl) {
            if (hasBookmarks && hasScores) {
                titleEl.textContent = 'Jump To';
            } else if (hasBookmarks) {
                titleEl.textContent = bmHeaderText;
            } else {
                titleEl.textContent = `Loaded Scores (${scores.flat.length})`;
            }
        }

        body.innerHTML = '';

        if (activeTab === 'sections' && hasBookmarks) {
            const activeIdx = bookmarks.findIndex((b) => b.active);

            if (bookmarks.length >= 2) {
                const navRow = document.createElement('div');
                navRow.className = 'mob-jump-prev-next-row';

                const prevBtn = document.createElement('button');
                prevBtn.type = 'button';
                prevBtn.className = 'mob-action-pill';
                prevBtn.textContent = '← Prev Section';
                prevBtn.disabled = activeIdx <= 0;
                prevBtn.addEventListener('click', () => {
                    const target = bookmarks[Math.max(0, activeIdx - 1)];
                    if (target) {
                        target.btn.click();
                        closeJumpSheet();
                    }
                });

                const nextBtn = document.createElement('button');
                nextBtn.type = 'button';
                nextBtn.className = 'mob-action-pill';
                nextBtn.textContent = 'Next Section →';
                nextBtn.disabled = activeIdx >= bookmarks.length - 1;
                nextBtn.addEventListener('click', () => {
                    const targetIdx = activeIdx < 0 ? 0 : Math.min(bookmarks.length - 1, activeIdx + 1);
                    const target = bookmarks[targetIdx];
                    if (target) {
                        target.btn.click();
                        closeJumpSheet();
                    }
                });

                navRow.appendChild(prevBtn);
                navRow.appendChild(nextBtn);
                body.appendChild(navRow);
            }

            const list = document.createElement('div');
            list.className = 'mob-jump-list';
            bookmarks.forEach((bm) => {
                const itemBtn = document.createElement('button');
                itemBtn.type = 'button';
                itemBtn.className = `mob-jump-item${bm.active ? ' active' : ''}`;

                const titleSpan = document.createElement('span');
                titleSpan.className = 'mob-jump-item-title';
                titleSpan.textContent = bm.name;
                itemBtn.appendChild(titleSpan);

                if (bm.barLabel) {
                    const metaSpan = document.createElement('span');
                    metaSpan.className = 'mob-jump-item-meta';
                    metaSpan.textContent = bm.barLabel;
                    itemBtn.appendChild(metaSpan);
                }

                itemBtn.addEventListener('click', () => {
                    bm.btn.click();
                    closeJumpSheet();
                });
                list.appendChild(itemBtn);
            });
            body.appendChild(list);
            return;
        }

        // Loaded Scores list
        const currIdx = scores.flat.findIndex((s) => s.active);
        if (scores.flat.length >= 2) {
            const navRow = document.createElement('div');
            navRow.className = 'mob-jump-prev-next-row';

            const prevBtn = document.createElement('button');
            prevBtn.type = 'button';
            prevBtn.className = 'mob-action-pill';
            prevBtn.textContent = '← Prev Score';
            prevBtn.disabled = currIdx <= 0;
            prevBtn.addEventListener('click', () => {
                const target = scores.flat[Math.max(0, currIdx - 1)];
                if (target) {
                    selectLoadedScoreByValue(target.value);
                    closeJumpSheet();
                }
            });

            const nextBtn = document.createElement('button');
            nextBtn.type = 'button';
            nextBtn.className = 'mob-action-pill';
            nextBtn.textContent = 'Next Score →';
            nextBtn.disabled = currIdx >= scores.flat.length - 1;
            nextBtn.addEventListener('click', () => {
                const targetIdx = currIdx < 0 ? 0 : Math.min(scores.flat.length - 1, currIdx + 1);
                const target = scores.flat[targetIdx];
                if (target) {
                    selectLoadedScoreByValue(target.value);
                    closeJumpSheet();
                }
            });

            navRow.appendChild(prevBtn);
            navRow.appendChild(nextBtn);
            body.appendChild(navRow);
        }

        const list = document.createElement('div');
        list.className = 'mob-jump-list';
        const showGroupHeaders = scores.groups.length > 1 || (scores.groups.length === 1 && scores.groups[0].label);

        scores.groups.forEach((group) => {
            if (showGroupHeaders && group.label) {
                const heading = document.createElement('div');
                heading.className = 'mob-jump-folder-heading';
                heading.textContent = group.label;
                list.appendChild(heading);
            }
            group.items.forEach((sc) => {
                const itemBtn = document.createElement('button');
                itemBtn.type = 'button';
                itemBtn.className = `mob-jump-item${sc.active ? ' active' : ''}`;

                const titleSpan = document.createElement('span');
                titleSpan.className = 'mob-jump-item-title';
                titleSpan.textContent = sc.label;
                itemBtn.appendChild(titleSpan);

                if (sc.active) {
                    const metaSpan = document.createElement('span');
                    metaSpan.className = 'mob-jump-item-meta';
                    metaSpan.textContent = 'Playing';
                    itemBtn.appendChild(metaSpan);
                }

                itemBtn.addEventListener('click', () => {
                    selectLoadedScoreByValue(sc.value);
                    closeJumpSheet();
                });
                list.appendChild(itemBtn);
            });
        });
        body.appendChild(list);
    }

    function syncTriggersUI() {
        const topBtn = getEl('mobileQuickJumpTopBtn');
        const subEl = getEl('mobileJumpSubtitle');
        const chevEl = getEl('mobileJumpChevron');
        const vpJumpBtn = getEl('viewportFloatingJumpBtn');
        const vpJumpLabel = getEl('viewportFloatingJumpLabel');

        const scoreLoaded = document.body.classList.contains('has-score-loaded');
        const isFullscreen = document.body.classList.contains('viewport-fullscreen');
        const bookmarks = readBookmarksFromDom();
        const scores = readLoadedScoresFromDom();

        const hasBookmarks = scoreLoaded && bookmarks.length > 0;
        const hasScores = scores.flat.length > 1 || (scores.flat.length === 1 && !scoreLoaded);
        const hasAnyTargets = hasBookmarks || hasScores;

        if (topBtn) {
            topBtn.classList.toggle('has-jump-targets', hasAnyTargets);
            topBtn.setAttribute('aria-expanded', String(sheetOpen));
        }
        if (chevEl) {
            if (hasAnyTargets) chevEl.removeAttribute('hidden');
            else chevEl.setAttribute('hidden', '');
        }
        if (subEl) {
            if (!hasAnyTargets) {
                subEl.hidden = true;
                subEl.textContent = '';
            } else {
                const activeBm = bookmarks.find((b) => b.active) || bookmarks[0];
                const currScoreIdx = scores.flat.findIndex((s) => s.active);
                const parts = [];
                if (hasBookmarks && activeBm) {
                    parts.push(activeBm.barLabel ? `${activeBm.name} · ${activeBm.barLabel}` : activeBm.name);
                }
                if (hasScores) {
                    parts.push(currScoreIdx >= 0 ? `${currScoreIdx + 1}/${scores.flat.length} scores` : `${scores.flat.length} scores`);
                }
                subEl.textContent = parts.join(' • ');
                subEl.hidden = false;
            }
        }

        const showVpJump = Boolean(isFullscreen && scoreLoaded && hasAnyTargets);
        document.body.classList.toggle('mob-has-jump-hud', showVpJump);
        if (vpJumpBtn) {
            vpJumpBtn.hidden = !showVpJump;
        }
        if (vpJumpLabel) {
            if (hasBookmarks && !hasScores) {
                const activeBm = bookmarks.find((b) => b.active);
                vpJumpLabel.textContent = activeBm ? activeBm.name : 'Sections';
            } else if (hasScores && !hasBookmarks) {
                vpJumpLabel.textContent = 'Scores';
            } else {
                vpJumpLabel.textContent = 'Jump';
            }
        }

        if (sheetOpen) {
            renderJumpSheet();
        }
    }

    function initMobileQuickJump() {
        const topBtn = getEl('mobileQuickJumpTopBtn');
        const vpJumpBtn = getEl('viewportFloatingJumpBtn');
        const sheet = getEl('mobileJumpSheet');
        const closeBtn = getEl('closeMobileJumpSheetBtn');
        const tabSec = getEl('mobileJumpTabSections');
        const tabSco = getEl('mobileJumpTabScores');

        if (topBtn) {
            topBtn.addEventListener('click', () => {
                if (!topBtn.classList.contains('has-jump-targets')) return;
                if (sheetOpen) closeJumpSheet();
                else openJumpSheet();
            });
        }

        if (vpJumpBtn) {
            vpJumpBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                if (sheetOpen) closeJumpSheet();
                else openJumpSheet();
            });
        }

        if (closeBtn) closeBtn.addEventListener('click', closeJumpSheet);
        if (sheet) {
            sheet.addEventListener('click', (e) => {
                if (e.target === sheet) closeJumpSheet();
            });
        }

        if (tabSec) {
            tabSec.addEventListener('click', () => {
                activeTab = 'sections';
                renderJumpSheet();
            });
        }
        if (tabSco) {
            tabSco.addEventListener('click', () => {
                activeTab = 'scores';
                renderJumpSheet();
            });
        }

        // Close Jump sheet when another mobile sheet opens
        ['mobileControlsPanelBtn', 'mobilePartPanelBtn', 'viewportFloatingControlsBtn', 'viewportFloatingPartBtn'].forEach((id) => {
            const btn = getEl(id);
            if (btn) btn.addEventListener('click', () => { if (sheetOpen) closeJumpSheet(); });
        });

        // Escape key closes Jump sheet before exiting Full Screen
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && sheetOpen) {
                e.preventDefault();
                e.stopImmediatePropagation();
                closeJumpSheet();
            }
        }, true);

        // Observe live DOM changes so triggers & active section stay synced automatically
        let rafPending = false;
        const scheduleSync = () => {
            if (rafPending) return;
            rafPending = true;
            requestAnimationFrame(() => {
                rafPending = false;
                syncTriggersUI();
            });
        };

        const bmList = getEl('scoreBookmarksList');
        if (bmList) {
            new MutationObserver(scheduleSync).observe(bmList, {
                childList: true,
                subtree: true,
                attributes: true,
                attributeFilter: ['class'],
            });
        }

        const scoresSel = getEl('scoresFolderSelect');
        if (scoresSel) {
            new MutationObserver(scheduleSync).observe(scoresSel, {
                childList: true,
                subtree: true,
                attributes: true,
            });
            scoresSel.addEventListener('change', scheduleSync);
        }

        const titleEl = getEl('mobileScoreTitle');
        if (titleEl) {
            new MutationObserver(scheduleSync).observe(titleEl, {
                childList: true,
                characterData: true,
                subtree: true,
            });
        }

        new MutationObserver(scheduleSync).observe(document.body, {
            attributes: true,
            attributeFilter: ['class'],
        });

        syncTriggersUI();
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initMobileQuickJump);
    } else {
        initMobileQuickJump();
    }
})();
