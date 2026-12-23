// NexResume builder.
//
// Architecture (read before changing anything):
//
//  * `state.doc` is the only source of truth on the client. Every edit writes
//    straight into it through a `data-field` path.
//  * Nothing ever rebuilds the document by reading the whole DOM. That pattern
//    was the cause of every "my data disappeared" bug: a field that was not
//    currently rendered came back as an empty string and overwrote good data.
//  * Saving posts `state.doc` verbatim. The server stores exactly that and
//    returns the stored document plus fresh preview HTML.
//  * The left editor is only re-rendered for structural changes (first paint,
//    Refresh, adding/removing an education row). Ordinary typing and toggling
//    never re-render it, so focus and caret position are never lost.
define(['core/ajax', 'core/notification'], function(Ajax, Notification) {
    'use strict';

    var MAX_PROJECTS = 3;
    var SAVE_DELAY = 500;

    var SECTION_KEYS = [
        'objective', 'education', 'projects', 'skills',
        'certifications', 'competitive', 'achievements', 'volunteering'
    ];
    var CONTACT_FIELDS = [
        {key: 'fullname', label: 'fullname'},
        {key: 'email', label: 'email'},
        {key: 'phone', label: 'phone'},
        {key: 'location', label: 'location'},
        {key: 'linkedin', label: 'linkedin'},
        {key: 'github', label: 'github'},
        {key: 'portfolio', label: 'portfoliourl'}
    ];
    var SKILL_GROUPS = [
        {key: 'languages', label: 'languages'},
        {key: 'frameworks', label: 'frameworks'},
        {key: 'tools', label: 'tools'},
        {key: 'fundamentals', label: 'fundamentals'}
    ];

    // ---------------------------------------------------------------- helpers

    var escapeHtml = function(value) {
        return String(value === null || value === undefined ? '' : value)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    };

    var linesToArray = function(text) {
        return String(text || '').split(/\r?\n/).map(function(line) {
            return line.trim();
        }).filter(Boolean);
    };

    var arrayToLines = function(list) {
        return (list || []).join('\n');
    };

    var clone = function(value) {
        return JSON.parse(JSON.stringify(value === undefined ? null : value));
    };

    /**
     * Parse a JSON payload that may arrive as a string, a double-encoded string,
     * or an already-decoded object.
     *
     * @param {*} raw
     * @return {*} Null when the value cannot be parsed.
     */
    var parseJson = function(raw) {
        if (raw === null || raw === undefined || raw === '') {
            return null;
        }
        if (typeof raw === 'object') {
            return raw;
        }
        var parsed;
        try {
            parsed = JSON.parse(String(raw));
        } catch (e) {
            return null;
        }
        if (typeof parsed === 'string') {
            try {
                parsed = JSON.parse(parsed);
            } catch (e) {
                return parsed;
            }
        }
        return parsed;
    };

    var truthy = function(value) {
        return value === true || value === 1 || value === '1' || value === 'true';
    };

    /**
     * Bring any document into the shape the renderer expects. Mirrors
     * document::normalize() on the PHP side.
     *
     * @param {Object} raw
     * @return {Object}
     */
    var normalizeDoc = function(raw) {
        var doc = (raw && typeof raw === 'object' && !Array.isArray(raw)) ? clone(raw) : {};

        doc.template = doc.template || 'professional';

        doc.contact = (doc.contact && typeof doc.contact === 'object') ? doc.contact : {};
        CONTACT_FIELDS.forEach(function(field) {
            doc.contact[field.key] = String(doc.contact[field.key] || '');
        });

        doc.objective = String(doc.objective || '');

        if (!Array.isArray(doc.education)) {
            doc.education = (doc.education && typeof doc.education === 'object') ? [doc.education] : [];
        }
        doc.education = doc.education.filter(function(row) {
            return row && typeof row === 'object';
        }).map(function(row) {
            return {
                school: String(row.school || ''),
                degree: String(row.degree || ''),
                dates: String(row.dates || ''),
                gpa: String(row.gpa || ''),
                coursework: String(row.coursework || '')
            };
        });
        if (!doc.education.length) {
            doc.education = [{school: '', degree: '', dates: '', gpa: '', coursework: ''}];
        }

        doc.skills = (doc.skills && typeof doc.skills === 'object') ? doc.skills : {};
        SKILL_GROUPS.forEach(function(group) {
            doc.skills[group.key] = String(doc.skills[group.key] || '');
        });

        doc.projects = Array.isArray(doc.projects) ? doc.projects.map(function(project) {
            return {
                id: parseInt(project.id, 10) || 0,
                name: String(project.name || ''),
                url: String(project.url || ''),
                stack: String(project.stack || ''),
                date: String(project.date || ''),
                bullets: Array.isArray(project.bullets) ? project.bullets.slice() : [],
                included: truthy(project.included)
            };
        }) : [];

        ['platforms', 'achievements', 'volunteering'].forEach(function(key) {
            doc[key] = Array.isArray(doc[key]) ? doc[key].slice() : [];
        });

        doc.certifications = Array.isArray(doc.certifications) ? doc.certifications.map(function(cert) {
            return {
                name: String(cert && cert.name ? cert.name : ''),
                link: String(cert && cert.link ? cert.link : ''),
                year: String(cert && cert.year ? cert.year : '')
            };
        }) : [];

        var sections = (doc.sections && typeof doc.sections === 'object') ? doc.sections : {};
        doc.sections = {};
        SECTION_KEYS.forEach(function(key) {
            // A missing key means "off" — matching !empty() in the PHP renderer.
            doc.sections[key] = truthy(sections[key]);
        });

        doc.sources = (doc.sources && typeof doc.sources === 'object') ? doc.sources : {};
        doc.meta = (doc.meta && typeof doc.meta === 'object') ? doc.meta : {};

        return doc;
    };

    /**
     * Write a dotted path into the document, creating containers as needed.
     *
     * @param {Object} target
     * @param {String} path
     * @param {*} value
     */
    var setPath = function(target, path, value) {
        var parts = String(path).split('.');
        var node = target;
        for (var i = 0; i < parts.length - 1; i++) {
            var key = parts[i];
            if (node[key] === null || typeof node[key] !== 'object') {
                node[key] = (/^\d+$/).test(parts[i + 1]) ? [] : {};
            }
            node = node[key];
        }
        node[parts[parts.length - 1]] = value;
    };

    /**
     * @param {Object} source
     * @param {String} path
     * @return {*} Undefined when any step is missing.
     */
    var getPath = function(source, path) {
        var parts = String(path).split('.');
        var node = source;
        for (var i = 0; i < parts.length; i++) {
            if (node === null || node === undefined) {
                return undefined;
            }
            node = node[parts[i]];
        }
        return node;
    };

    // --------------------------------------------------------------- rendering

    var str = function(state, key, fallback) {
        return state.strings[key] || fallback || key;
    };

    var textField = function(state, label, path, value, multiline) {
        var disabled = state.canManage ? '' : ' disabled';
        var safe = escapeHtml(value);
        var control = multiline
            ? '<textarea data-field="' + path + '" rows="4"' + disabled + '>' + safe + '</textarea>'
            : '<input type="text" data-field="' + path + '" value="' + safe + '"' + disabled + '>';
        return '<label class="nr-field"><span>' + escapeHtml(label) + '</span>' + control + '</label>';
    };

    var includeToggle = function(state, key, checked) {
        var disabled = state.canManage ? '' : ' disabled';
        return '<label class="nr-toggle"><input type="checkbox" data-section="' + key + '"' +
            (checked ? ' checked' : '') + disabled + '> ' +
            escapeHtml(str(state, 'includesection', 'Include on resume')) + '</label>';
    };

    var badge = function(state, kind) {
        var label = kind === 'auto'
            ? str(state, 'badge_auto', 'Platform')
            : str(state, 'badge_yours', 'Yours');
        return '<span class="nr-badge nr-badge--' + kind + '">' + escapeHtml(label) + '</span>';
    };

    var blockOpen = function(title, extra, open, key) {
        return '<details class="nr-block"' + (open ? ' open' : '') + ' data-block="' + key + '">' +
            '<summary><span class="nr-block__label">' + escapeHtml(title) + extra + '</span></summary>' +
            '<div class="nr-block__body">';
    };

    var blockClose = function() {
        return '</div></details>';
    };

    var renderTemplatePicker = function(state, doc) {
        var current = String(doc.template || 'professional');
        var disabled = state.canManage ? '' : ' disabled';
        var html = '<div class="nr-templates">';
        html += '<h3 class="nr-templates__title">' + escapeHtml(str(state, 'templates', 'Resume template')) + '</h3>';
        html += '<p class="nr-hint">' + escapeHtml(str(state, 'templates_help', '')) + '</p>';
        html += '<div class="nr-templates__grid" role="radiogroup" aria-label="' +
            escapeHtml(str(state, 'templates', 'Resume template')) + '">';
        state.templates.forEach(function(template) {
            if (!template || !template.id) {
                return;
            }
            var active = current === String(template.id);
            html += '<label class="nr-template-card' + (active ? ' is-active' : '') + '">';
            html += '<input type="radio" name="nr-template" value="' + escapeHtml(template.id) + '"' +
                (active ? ' checked' : '') + disabled + ' data-template-pick="1">';
            html += '<span class="nr-template-card__mock nr-template-card__mock--' +
                escapeHtml(template.id) + '" aria-hidden="true"></span>';
            html += '<span class="nr-template-card__body"><strong>' + escapeHtml(template.name) + '</strong>' +
                '<span>' + escapeHtml(template.desc) + '</span></span>';
            html += '</label>';
        });
        html += '</div></div>';
        return html;
    };

    var renderContact = function(state, doc) {
        var html = blockOpen(str(state, 'contact', 'Contact'), '', true, 'contact');
        html += '<div class="nr-fields nr-fields--2">';
        CONTACT_FIELDS.forEach(function(field) {
            html += textField(state, str(state, field.label, field.key), 'contact.' + field.key,
                doc.contact[field.key], false);
        });
        html += '</div>';
        return html + blockClose();
    };

    var renderObjective = function(state, doc) {
        var on = doc.sections.objective;
        var html = blockOpen(str(state, 'objective', 'Objective'), badge(state, 'yours'),
            on || doc.objective.trim() !== '', 'objective');
        html += includeToggle(state, 'objective', on);
        html += textField(state, str(state, 'objective', 'Objective'), 'objective', doc.objective, true);
        return html + blockClose();
    };

    var renderEducation = function(state, doc) {
        var html = blockOpen(str(state, 'education', 'Education'), badge(state, 'yours'), true, 'education');
        html += includeToggle(state, 'education', doc.sections.education);
        doc.education.forEach(function(row, index) {
            html += '<div class="nr-edu" data-edu-index="' + index + '">';
            html += '<div class="nr-edu__head"><strong>' +
                escapeHtml(str(state, 'education', 'Education')) + ' ' + (index + 1) + '</strong>';
            if (state.canManage && doc.education.length > 1) {
                html += '<button type="button" class="nxf-btn nxf-btn--sm" data-action="remove-education"' +
                    ' data-edu-index="' + index + '">' +
                    escapeHtml(str(state, 'removeeducation', 'Remove')) + '</button>';
            }
            html += '</div>';
            html += textField(state, str(state, 'school', 'Institution'), 'education.' + index + '.school', row.school, false);
            html += textField(state, str(state, 'degree', 'Degree'), 'education.' + index + '.degree', row.degree, false);
            html += '<div class="nr-fields nr-fields--2">';
            html += textField(state, str(state, 'dates', 'Dates'), 'education.' + index + '.dates', row.dates, false);
            html += textField(state, str(state, 'gpa', 'CGPA / GPA'), 'education.' + index + '.gpa', row.gpa, false);
            html += '</div>';
            html += textField(state, str(state, 'coursework', 'Coursework'),
                'education.' + index + '.coursework', row.coursework, true);
            html += '</div>';
        });
        if (state.canManage) {
            html += '<button type="button" class="nxf-btn nxf-btn--sm" data-action="add-education">' +
                escapeHtml(str(state, 'addeducation', 'Add education')) + '</button>';
        }
        return html + blockClose();
    };

    var renderProjects = function(state, doc) {
        var html = blockOpen(str(state, 'projects', 'Projects'), badge(state, 'auto'), true, 'projects');
        html += includeToggle(state, 'projects', doc.sections.projects);
        html += '<p class="nr-hint">' + escapeHtml(str(state, 'selectprojects', '')) + '</p>';

        if (!doc.projects.length) {
            html += '<p class="nr-empty">' + escapeHtml(str(state, 'noprojects', 'No projects yet.')) + '</p>';
            return html + blockClose();
        }

        var selected = doc.projects.filter(function(project) {
            return project.included;
        }).length;
        html += '<p class="nr-hint nr-hint--count" data-region="project-count">' +
            selected + ' / ' + MAX_PROJECTS + ' selected</p>';

        var disabled = state.canManage ? '' : ' disabled';
        doc.projects.forEach(function(project, index) {
            html += '<div class="nr-project" data-project-index="' + index + '">';
            html += '<label class="nr-check"><input type="checkbox" data-project-include="' + index + '"' +
                (project.included ? ' checked' : '') + disabled + '> ' + escapeHtml(project.name) + '</label>';
            html += textField(state, str(state, 'projectname', 'Project'),
                'projects.' + index + '.name', project.name, false);
            html += textField(state, str(state, 'projecturl', 'Repository URL'),
                'projects.' + index + '.url', project.url, false);
            html += textField(state, str(state, 'projectstack', 'Tech stack'),
                'projects.' + index + '.stack', project.stack, false);
            html += textField(state, str(state, 'projectdate', 'Date'),
                'projects.' + index + '.date', project.date, false);
            html += textField(state, str(state, 'bullets', 'Bullet points'),
                'projects.' + index + '.bullets', arrayToLines(project.bullets), true);
            html += '</div>';
        });
        return html + blockClose();
    };

    var renderSkills = function(state, doc) {
        var html = blockOpen(str(state, 'skills', 'Technical skills'), badge(state, 'auto'), true, 'skills');
        html += includeToggle(state, 'skills', doc.sections.skills);
        html += '<div class="nr-fields nr-fields--2">';
        SKILL_GROUPS.slice(0, 3).forEach(function(group) {
            html += textField(state, str(state, group.label, group.key),
                'skills.' + group.key, doc.skills[group.key], false);
        });
        html += '</div>';
        html += textField(state, str(state, 'fundamentals', 'Fundamentals'),
            'skills.fundamentals', doc.skills.fundamentals, true);
        return html + blockClose();
    };

    var renderCertifications = function(state, doc) {
        var lines = doc.certifications.map(function(cert) {
            return [cert.name, cert.link, cert.year].filter(Boolean).join(' | ');
        }).join('\n');
        var html = blockOpen(str(state, 'certifications', 'Certifications'), badge(state, 'yours'),
            doc.sections.certifications || lines !== '', 'certifications');
        html += includeToggle(state, 'certifications', doc.sections.certifications);
        html += textField(state, 'Name | Link | Year', 'certifications', lines, true);
        return html + blockClose();
    };

    var renderLineBlock = function(state, doc, key, sectionKey, titleKey, kind) {
        var lines = arrayToLines(doc[key]);
        var html = blockOpen(str(state, titleKey, key), badge(state, kind),
            doc.sections[sectionKey] || lines !== '', sectionKey);
        html += includeToggle(state, sectionKey, doc.sections[sectionKey]);
        html += textField(state, str(state, 'lines', 'Entries (one per line)'), key, lines, true);
        return html + blockClose();
    };

    var renderEditor = function(state, doc) {
        return renderTemplatePicker(state, doc)
            + renderContact(state, doc)
            + renderObjective(state, doc)
            + renderEducation(state, doc)
            + renderProjects(state, doc)
            + renderSkills(state, doc)
            + renderCertifications(state, doc)
            + renderLineBlock(state, doc, 'platforms', 'competitive', 'competitive', 'auto')
            + renderLineBlock(state, doc, 'achievements', 'achievements', 'achievements', 'yours')
            + renderLineBlock(state, doc, 'volunteering', 'volunteering', 'volunteering', 'yours');
    };

    // ------------------------------------------------------------ DOM plumbing

    var editorBody = function(state) {
        return state.root.querySelector('[data-region="editor-body"]');
    };

    var openBlocks = function(state) {
        var open = {};
        var body = editorBody(state);
        if (body) {
            body.querySelectorAll('details.nr-block[open]').forEach(function(node) {
                open[node.getAttribute('data-block')] = true;
            });
        }
        return open;
    };

    var restoreBlocks = function(state, open) {
        if (!open || !Object.keys(open).length) {
            return;
        }
        var body = editorBody(state);
        if (!body) {
            return;
        }
        body.querySelectorAll('details.nr-block').forEach(function(node) {
            if (open[node.getAttribute('data-block')]) {
                node.setAttribute('open', 'open');
            }
        });
    };

    /**
     * Full editor repaint. Only for structural changes — see the file header.
     *
     * @param {Object} state
     */
    var paintEditor = function(state) {
        var body = editorBody(state);
        if (!body) {
            return;
        }
        var open = openBlocks(state);
        body.innerHTML = renderEditor(state, state.doc);
        restoreBlocks(state, open);
    };

    /**
     * Reconcile existing controls with the document without re-rendering, so the
     * user never loses focus while typing.
     *
     * @param {Object} state
     */
    var syncControls = function(state) {
        var doc = state.doc;
        var root = state.root;
        var active = document.activeElement;

        root.querySelectorAll('[data-field]').forEach(function(input) {
            if (input === active) {
                return;
            }
            var path = input.getAttribute('data-field');

            // Certifications are stored as objects but edited as "Name | Link | Year" lines.
            if (path === 'certifications') {
                input.value = doc.certifications.map(function(cert) {
                    return [cert.name, cert.link, cert.year].filter(Boolean).join(' | ');
                }).join('\n');
                return;
            }

            var value = getPath(doc, path);
            if (Array.isArray(value)) {
                value = arrayToLines(value);
            }
            input.value = value === null || value === undefined ? '' : String(value);
        });

        root.querySelectorAll('[data-section]').forEach(function(box) {
            box.checked = !!doc.sections[box.getAttribute('data-section')];
        });

        root.querySelectorAll('[data-project-include]').forEach(function(box) {
            var index = parseInt(box.getAttribute('data-project-include'), 10);
            var project = doc.projects[index];
            box.checked = !!(project && project.included);
        });

        var current = String(doc.template || 'professional');
        root.querySelectorAll('.nr-template-card').forEach(function(card) {
            var radio = card.querySelector('[data-template-pick]');
            var on = !!(radio && String(radio.value) === current);
            card.classList.toggle('is-active', on);
            if (radio) {
                radio.checked = on;
            }
        });

        var counter = root.querySelector('[data-region="project-count"]');
        if (counter) {
            var selected = doc.projects.filter(function(project) {
                return project.included;
            }).length;
            counter.textContent = selected + ' / ' + MAX_PROJECTS + ' selected';
        }
    };

    var setStatus = function(state, message, ok) {
        var node = state.root.querySelector('[data-region="status"]');
        if (!node) {
            return;
        }
        node.textContent = message || '';
        node.classList.toggle('nr-status--ok', !!ok);
        node.classList.toggle('is-visible', !!String(message || '').trim());
    };

    var setPreview = function(state, html) {
        var node = state.root.querySelector('[data-region="preview"]');
        // Never blank a good preview with an empty response.
        if (!node || !html) {
            return;
        }
        // Replacing the markup while the user is typing inside it would drop the
        // caret, so leave it alone until they move away.
        if (node.querySelector('[data-edit]:focus')) {
            return;
        }
        node.innerHTML = html;
    };

    var updateHeaderStats = function(state) {
        var doc = state.doc;
        var sources = doc.sources || {};
        var completeness = parseInt(doc.meta && doc.meta.completeness, 10) || 0;
        var projects = doc.projects.filter(function(project) {
            return project.included;
        }).length;
        var platforms = doc.platforms.length || parseInt(sources.platformcount, 10) || 0;
        var skills = SKILL_GROUPS.reduce(function(carry, group) {
            return carry.concat(String(doc.skills[group.key] || '').split(','));
        }, []).map(function(item) {
            return item.trim();
        }).filter(Boolean).length;

        var apply = function(key, value, percent) {
            percent = Math.max(0, Math.min(100, percent));

            var valueNode = state.root.querySelector('[data-header-stat="' + key + '"]');
            if (valueNode) {
                valueNode.textContent = value;
            }

            var dial = state.root.querySelector('[data-region="ring-' + key + '"]');
            if (!dial) {
                return;
            }
            dial.setAttribute('data-pct', String(percent));
            var ring = dial.querySelector('.nxf-wring__prog');
            if (ring) {
                // Track circumference is 2 * PI * r where r = 42 (see header.mustache).
                var circumference = 2 * Math.PI * 42;
                var length = (percent / 100) * circumference;
                ring.style.strokeDasharray = length.toFixed(2) + ' 264';
            }
        };

        apply('completeness', completeness + '%', completeness);
        apply('projects', String(projects), projects * 25);
        apply('platforms', String(platforms), platforms * 20);
        apply('skills', String(skills), skills * 5);
    };

    // ----------------------------------------------------------------- saving

    /**
     * Post the current document. Resolves with the server response.
     *
     * @param {Object} state
     * @param {Object} options `repaint` forces a full editor repaint on success.
     * @return {Promise}
     */
    var save = function(state, options) {
        options = options || {};
        if (!state.canManage) {
            return Promise.resolve(null);
        }

        var payload = clone(state.doc);
        setStatus(state, str(state, 'saving', 'Saving…'));

        return Ajax.call([{
            methodname: 'local_nexresume_save_resume',
            args: {resumejson: JSON.stringify(payload)}
        }])[0].then(function(response) {
            var stored = normalizeDoc(parseJson(response.resumejson));

            // If the user kept editing while the request was in flight, keep their
            // newer document and only adopt the server-computed metadata.
            if (state.dirtySince <= state.saveStartedAt) {
                state.doc = stored;
            }
            state.doc.sources = stored.sources;
            state.doc.meta = stored.meta;

            setPreview(state, response.previewhtml);
            if (options.repaint) {
                paintEditor(state);
            } else {
                syncControls(state);
            }
            updateHeaderStats(state);
            setStatus(state, str(state, 'saved', 'Resume saved.'), true);
            return response;
        }).catch(function(error) {
            setStatus(state, '');
            Notification.exception(error);
        });
    };

    var scheduleSave = function(state, options) {
        if (!state.canManage || !state.ready) {
            return;
        }
        state.dirtySince = Date.now();
        if (state.saveTimer) {
            clearTimeout(state.saveTimer);
        }
        state.saveTimer = setTimeout(function() {
            state.saveTimer = null;
            state.saveStartedAt = Date.now();
            save(state, options);
        }, SAVE_DELAY);
    };

    var saveNow = function(state, options) {
        if (state.saveTimer) {
            clearTimeout(state.saveTimer);
            state.saveTimer = null;
        }
        state.saveStartedAt = Date.now();
        return save(state, options);
    };

    // --------------------------------------------------------------- handlers

    /**
     * Apply one editor control's value into the document.
     *
     * @param {Object} state
     * @param {HTMLElement} input
     */
    var applyFieldEdit = function(state, input) {
        var path = input.getAttribute('data-field');
        if (!path) {
            return;
        }
        var value = input.value;

        if (path === 'certifications') {
            state.doc.certifications = linesToArray(value).map(function(line) {
                var parts = line.split('|').map(function(part) {
                    return part.trim();
                });
                return {name: parts[0] || '', link: parts[1] || '', year: parts[2] || ''};
            }).filter(function(cert) {
                return cert.name !== '';
            });
            return;
        }

        if (path === 'platforms' || path === 'achievements' || path === 'volunteering') {
            state.doc[path] = linesToArray(value);
            return;
        }

        if ((/^projects\.\d+\.bullets$/).test(path)) {
            setPath(state.doc, path, linesToArray(value));
            return;
        }

        setPath(state.doc, path, value);
    };

    /**
     * Map a preview `data-edit` path to the matching editor control.
     *
     * @param {Object} state
     * @param {String} path
     */
    var syncEditorControl = function(state, path) {
        var bullet = String(path).match(/^projects\.(\d+)\.bullets\.\d+$/);
        var selector = bullet ? 'projects.' + bullet[1] + '.bullets' : path;
        var input = state.root.querySelector('[data-field="' + selector + '"]');
        if (!input || input === document.activeElement) {
            return;
        }
        var value = getPath(state.doc, selector);
        input.value = Array.isArray(value) ? arrayToLines(value) : String(value === undefined ? '' : value);
    };

    var bindEditorInput = function(state) {
        state.root.addEventListener('input', function(event) {
            if (!state.canManage || !state.ready) {
                return;
            }

            var live = event.target.closest('[data-edit]');
            if (live) {
                // Inline preview editing.
                setPath(state.doc, live.getAttribute('data-edit'),
                    (live.innerText || '').replace(/\u00a0/g, ' '));
                syncEditorControl(state, live.getAttribute('data-edit'));
                scheduleSave(state);
                return;
            }

            var field = event.target.closest('[data-field]');
            if (field) {
                applyFieldEdit(state, field);
                scheduleSave(state);
            }
        });
    };

    var bindToggles = function(state) {
        state.root.addEventListener('change', function(event) {
            if (!state.canManage || !state.ready) {
                return;
            }

            var sectionBox = event.target.closest('[data-section]');
            if (sectionBox) {
                var key = sectionBox.getAttribute('data-section');
                state.doc.sections[key] = !!sectionBox.checked;
                state.dirtySince = Date.now();
                saveNow(state);
                return;
            }

            var projectBox = event.target.closest('[data-project-include]');
            if (projectBox) {
                var index = parseInt(projectBox.getAttribute('data-project-include'), 10);
                var project = state.doc.projects[index];
                if (!project) {
                    return;
                }
                if (projectBox.checked) {
                    var selected = state.doc.projects.filter(function(item) {
                        return item.included;
                    }).length;
                    if (selected >= MAX_PROJECTS) {
                        projectBox.checked = false;
                        setStatus(state, str(state, 'projectlimit', 'Maximum 3 projects.'));
                        return;
                    }
                }
                project.included = !!projectBox.checked;
                state.dirtySince = Date.now();
                syncControls(state);
                saveNow(state);
                return;
            }

            var templateRadio = event.target.closest('[data-template-pick]');
            if (templateRadio) {
                state.doc.template = templateRadio.value || 'professional';
                state.dirtySince = Date.now();
                syncControls(state);
                saveNow(state);
            }
        });
    };

    var bindActions = function(state) {
        state.root.addEventListener('click', function(event) {
            // Links inside the editable preview must not navigate away.
            if (event.target.closest('[data-region="preview"] a')) {
                event.preventDefault();
            }

            if (event.target.closest('[data-action="save"]')) {
                saveNow(state);
                return;
            }

            if (event.target.closest('[data-action="export"]')) {
                exportPdf(state);
                return;
            }

            var refreshBtn = event.target.closest('[data-action="refresh"]');
            if (refreshBtn) {
                refreshBtn.disabled = true;
                setStatus(state, str(state, 'refreshing', 'Refreshing…'));
                load(state, true).then(function() {
                    setStatus(state, str(state, 'saved', 'Resume saved.'), true);
                }).finally(function() {
                    refreshBtn.disabled = false;
                });
                return;
            }

            if (!state.canManage) {
                return;
            }

            if (event.target.closest('[data-action="add-education"]')) {
                state.doc.education.push({school: '', degree: '', dates: '', gpa: '', coursework: ''});
                paintEditor(state);
                saveNow(state, {repaint: true});
                return;
            }

            var removeBtn = event.target.closest('[data-action="remove-education"]');
            if (removeBtn) {
                var index = parseInt(removeBtn.getAttribute('data-edu-index'), 10);
                state.doc.education.splice(index, 1);
                if (!state.doc.education.length) {
                    state.doc.education = [{school: '', degree: '', dates: '', gpa: '', coursework: ''}];
                }
                paintEditor(state);
                saveNow(state, {repaint: true});
            }
        });

        // Persist inline preview edits when the user leaves the field.
        state.root.addEventListener('focusout', function(event) {
            if (!state.canManage || !state.ready) {
                return;
            }
            var live = event.target.closest('[data-edit]');
            if (!live) {
                return;
            }
            var path = live.getAttribute('data-edit');
            setPath(state.doc, path, (live.innerText || '').replace(/\u00a0/g, ' ').trim());
            syncEditorControl(state, path);
            scheduleSave(state);
        });
    };

    // ------------------------------------------------------------------ export

    var exportPdf = function(state) {
        // Open the print target synchronously so it is not treated as a popup.
        var win = null;
        try {
            win = window.open('', '_blank');
        } catch (e) {
            win = null;
        }

        setStatus(state, str(state, 'saving', 'Saving…'));
        Ajax.call([{
            methodname: 'local_nexresume_save_resume',
            args: {resumejson: JSON.stringify(clone(state.doc)), wantprint: true}
        }])[0].then(function(response) {
            var html = response.printhtml || '';
            if (!html) {
                if (win && !win.closed) {
                    win.close();
                }
                setStatus(state, '');
                return;
            }

            state.doc = normalizeDoc(parseJson(response.resumejson));
            setPreview(state, response.previewhtml);
            syncControls(state);
            updateHeaderStats(state);
            setStatus(state, str(state, 'saved', 'Resume saved.'), true);

            var target = win;
            var frame = null;
            if (!target || target.closed) {
                frame = document.createElement('iframe');
                frame.setAttribute('aria-hidden', 'true');
                frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
                document.body.appendChild(frame);
                target = frame.contentWindow;
            }

            var targetDoc = target.document;
            targetDoc.open();
            targetDoc.write(html);
            targetDoc.close();
            target.focus();
            setTimeout(function() {
                try {
                    target.print();
                } catch (e) {
                    // Printing blocked — the rendered document is still visible.
                }
                if (frame) {
                    setTimeout(function() {
                        frame.remove();
                    }, 1500);
                }
            }, 350);
        }).catch(function(error) {
            if (win && !win.closed) {
                win.close();
            }
            setStatus(state, '');
            Notification.exception(error);
        });
    };

    // -------------------------------------------------------------- lifecycle

    /**
     * Fetch the document from the server and repaint everything.
     *
     * @param {Object} state
     * @param {Boolean} refresh Re-pull platform data.
     * @return {Promise}
     */
    var load = function(state, refresh) {
        state.ready = false;
        return Ajax.call([{
            methodname: 'local_nexresume_get_resume',
            args: {refresh: !!refresh}
        }])[0].then(function(response) {
            var incoming = parseJson(response.resumejson);
            if (incoming) {
                state.doc = normalizeDoc(incoming);
            }
            var templates = parseJson(response.templatesjson);
            if (templates) {
                state.templates = Array.isArray(templates) ? templates : Object.values(templates);
            }
            paintEditor(state);
            setPreview(state, response.previewhtml);
            updateHeaderStats(state);
            state.ready = true;
            return state.doc;
        }).catch(function(error) {
            state.ready = true;
            Notification.exception(error);
        });
    };

    var readSeed = function(id) {
        var node = document.getElementById(id);
        return node ? parseJson((node.textContent || '').trim()) : null;
    };

    var init = function(config) {
        var root = document.getElementById('nr-builder');
        if (!root) {
            return;
        }

        config = config || {};
        var state = {
            root: root,
            strings: config.strings || {},
            canManage: !!config.canManage,
            templates: Array.isArray(config.templates) ? config.templates : [],
            doc: normalizeDoc(null),
            ready: false,
            saveTimer: null,
            dirtySince: 0,
            saveStartedAt: 0
        };

        bindEditorInput(state);
        bindToggles(state);
        bindActions(state);

        // Paint from the server-rendered seed first so a slow or failed Ajax call
        // can never leave the editor blank.
        var seedDoc = readSeed('nr-initial-resume');
        var seedPreview = readSeed('nr-initial-preview');
        if (seedDoc) {
            state.doc = normalizeDoc(seedDoc);
            paintEditor(state);
            if (typeof seedPreview === 'string') {
                setPreview(state, seedPreview);
            }
            updateHeaderStats(state);
            state.ready = true;
        } else {
            load(state, false);
        }
    };

    return {init: init};
});
