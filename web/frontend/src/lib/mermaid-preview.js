// Mermaid is a large bundle (~5 MB) that most notes never use, so it is
// loaded on demand only when the preview contains a ```mermaid fence.
const mermaidScript = '/vendor/mermaid/mermaid.min.js';

let mermaidLoader = null;
let diagramCounter = 0;
let renderQueue = Promise.resolve();
let renderedTheme = '';
const containerGenerations = new WeakMap();
const containerStyleSheets = new WeakMap();
const activeContainers = new Set();
let themeObserver = null;

function isStyleElement(node) {
    return node?.nodeType === 1 && node.tagName?.toLowerCase() === 'style';
}

function loadMermaid() {
    if (globalThis.mermaid?.render) return Promise.resolve(globalThis.mermaid);
    if (mermaidLoader) return mermaidLoader;
    mermaidLoader = new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = mermaidScript;
        script.dataset.mermaidScript = mermaidScript;
        script.addEventListener('load', () => {
            if (!globalThis.mermaid?.render) {
                reject(new Error('A biblioteca do Mermaid não foi inicializada.'));
                return;
            }
            resolve(globalThis.mermaid);
        }, { once: true });
        script.addEventListener('error', () => {
            reject(new Error(`Não foi possível carregar ${mermaidScript}.`));
        }, { once: true });
        document.head.append(script);
    }).catch(error => {
        mermaidLoader = null;
        throw error;
    });
    return mermaidLoader;
}

function currentTheme() {
    return document.documentElement.dataset.theme === 'light' ? 'default' : 'dark';
}

function configureMermaid(library) {
    const fontFamily = getComputedStyle(document.documentElement)
        .getPropertyValue('--font-sans').trim();
    library.initialize({
        startOnLoad: false,
        securityLevel: 'strict',
        suppressErrorRendering: true,
        theme: currentTheme(),
        fontFamily: fontFamily || 'sans-serif',
        fontSize: 13
    });
    renderedTheme = currentTheme();
}

// Mermaid inserts an inline <style> and writes style attributes while it
// renders. The app serves a strict `style-src 'self'` CSP, so both would be
// blocked and the diagram would lose its styling. During rendering we capture
// the stylesheet text and route style attributes through CSSOM; afterwards the
// captured CSS is applied with a constructed stylesheet instead.
async function renderWithStylesheetCapture(library, id, source) {
    const capturedStyleNodes = [];
    const originalSetAttribute = Element.prototype.setAttribute;
    const originalSetAttributeNS = Element.prototype.setAttributeNS;
    const originalInsertBefore = Node.prototype.insertBefore;
    const originalAppendChild = Node.prototype.appendChild;
    const captureStyle = node => {
        if (!isStyleElement(node)) return false;
        capturedStyleNodes.push(node);
        return true;
    };

    Element.prototype.setAttribute = function (name, value) {
        if (String(name).toLowerCase() === 'style' && this.style) {
            this.style.cssText = String(value);
            return;
        }
        return originalSetAttribute.call(this, name, value);
    };
    Element.prototype.setAttributeNS = function (namespace, name, value) {
        if (String(name).toLowerCase() === 'style' && this.style) {
            this.style.cssText = String(value);
            return;
        }
        return originalSetAttributeNS.call(this, namespace, name, value);
    };
    Node.prototype.insertBefore = function (node, reference) {
        if (captureStyle(node)) return node;
        return originalInsertBefore.call(this, node, reference);
    };
    Node.prototype.appendChild = function (node) {
        if (captureStyle(node)) return node;
        return originalAppendChild.call(this, node);
    };

    try {
        const result = await library.render(id, source);
        const css = capturedStyleNodes.map(node => node.textContent || '').join('\n');
        return { ...result, css };
    } finally {
        Element.prototype.setAttribute = originalSetAttribute;
        Element.prototype.setAttributeNS = originalSetAttributeNS;
        Node.prototype.insertBefore = originalInsertBefore;
        Node.prototype.appendChild = originalAppendChild;
    }
}

// Remove the pieces that CSP would block. The remaining inline declarations
// are kept aside and re-applied through CSSOM after insertion.
function prepareRenderedSvg(markup, capturedCSS) {
    // Labels are rendered as HTML inside <foreignObject>, so Mermaid may emit
    // markup that is valid HTML but not well-formed XML (`<br>`, `&nbsp;`,
    // unclosed void tags). Parsing as `image/svg+xml` rejects those otherwise
    // correct diagrams, so use the HTML parser, which understands SVG foreign
    // content and keeps the SVG namespace intact.
    const parsed = new DOMParser().parseFromString(markup, 'text/html');
    const root = parsed.querySelector('svg');
    if (!root || root.nodeName.toLowerCase() !== 'svg') {
        throw new Error('O Mermaid gerou um SVG inválido.');
    }

    const css = [];
    if (capturedCSS.trim()) css.push(capturedCSS);
    for (const style of [...root.querySelectorAll('style')]) {
        css.push(style.textContent || '');
        style.remove();
    }

    // Inline styles are re-applied through CSSOM after the SVG is inserted.
    // That keeps their cascade priority without triggering `style-src-attr`.
    let counter = 0;
    const inlineStyles = new Map();
    for (const element of [...root.querySelectorAll('[style]')]) {
        const declarations = element.getAttribute('style') || '';
        if (!declarations.trim()) {
            element.removeAttribute('style');
            continue;
        }
        const key = String(++counter);
        element.setAttribute('data-mermaid-inline-style', key);
        element.removeAttribute('style');
        inlineStyles.set(key, declarations);
    }
    return { root, css: css.join('\n'), inlineStyles };
}

function applyInlineStyles(host, inlineStyles) {
    if (!inlineStyles.size) return;
    for (const element of host.querySelectorAll('[data-mermaid-inline-style]')) {
        const declarations = inlineStyles.get(element.getAttribute('data-mermaid-inline-style'));
        if (declarations) element.style.cssText = declarations;
        element.removeAttribute('data-mermaid-inline-style');
    }
}

function clearStyleSheet(container) {
    const sheets = containerStyleSheets.get(container);
    if (!sheets?.length) return;
    document.adoptedStyleSheets = document.adoptedStyleSheets
        .filter(sheet => !sheets.includes(sheet));
    containerStyleSheets.delete(container);
}

function applyStyleSheet(container, css) {
    clearStyleSheet(container);
    if (!css.trim() || typeof CSSStyleSheet !== 'function' || !('adoptedStyleSheets' in document)) return;
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(css);
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
    containerStyleSheets.set(container, [sheet]);
}

function ensureWrapper(pre) {
    const parent = pre.parentElement;
    if (parent?.classList.contains('mermaid-block')) return parent;
    const wrapper = document.createElement('div');
    wrapper.className = 'mermaid-block';
    if (pre.dataset.sourceLine) {
        wrapper.dataset.sourceLine = pre.dataset.sourceLine;
        // Keep a single visible landmark at the diagram's position; a hidden
        // source block would report a zero rect to the scroll sync.
        delete pre.dataset.sourceLine;
    }
    pre.replaceWith(wrapper);
    wrapper.append(pre);
    return wrapper;
}

function showMermaidError(pre, error) {
    if (!pre) return;
    const wrapper = ensureWrapper(pre);
    pre.hidden = false;
    wrapper.querySelector('.mermaid-diagram')?.remove();
    let message = wrapper.querySelector('.mermaid-error');
    if (!message) {
        message = document.createElement('p');
        message.className = 'mermaid-error';
        wrapper.append(message);
    }
    message.textContent = `Não foi possível renderizar o diagrama Mermaid: ${error?.message || error}`;
}

function nextGeneration(container) {
    const generation = (containerGenerations.get(container) || 0) + 1;
    containerGenerations.set(container, generation);
    return generation;
}

function isCurrent(container, generation) {
    return generation === containerGenerations.get(container) && container.isConnected;
}

async function runRender(container, generation) {
    if (!isCurrent(container, generation)) return;
    const blocks = [...container.querySelectorAll('pre > code.language-mermaid')];
    if (!blocks.length) {
        clearStyleSheet(container);
        activeContainers.delete(container);
        return;
    }

    let library;
    try {
        library = await loadMermaid();
    } catch (error) {
        if (!isCurrent(container, generation)) return;
        for (const code of blocks) showMermaidError(code.closest('pre'), error);
        return;
    }
    if (!isCurrent(container, generation)) return;
    configureMermaid(library);

    const prepared = [];
    for (const code of blocks) {
        if (!isCurrent(container, generation)) return;
        const pre = code.closest('pre');
        const source = code.textContent;
        if (!pre || !source.trim()) continue;
        const id = `mermaid-diagram-${++diagramCounter}`;
        try {
            const result = await renderWithStylesheetCapture(library, id, source);
            if (!isCurrent(container, generation)) return;
            prepared.push({
                pre,
                bindFunctions: result.bindFunctions,
                ...prepareRenderedSvg(result.svg, result.css)
            });
        } catch (error) {
            if (!isCurrent(container, generation)) return;
            showMermaidError(pre, error);
        }
    }
    if (!isCurrent(container, generation)) return;

    applyStyleSheet(container, prepared.map(item => item.css).join('\n'));
    for (const item of prepared) {
        if (!item.pre.isConnected) continue;
        const wrapper = ensureWrapper(item.pre);
        item.pre.hidden = true;
        wrapper.querySelector('.mermaid-diagram')?.remove();
        wrapper.querySelector('.mermaid-error')?.remove();
        const host = document.createElement('div');
        host.className = 'mermaid-diagram';
        host.append(document.importNode(item.root, true));
        applyInlineStyles(host, item.inlineStyles);
        wrapper.append(host);
        item.bindFunctions?.(host);
    }
    activeContainers.add(container);
    ensureThemeObserver();
}

function ensureThemeObserver() {
    if (themeObserver) return;
    themeObserver = new MutationObserver(() => {
        if (currentTheme() === renderedTheme) return;
        for (const container of [...activeContainers]) {
            if (!container.isConnected) {
                activeContainers.delete(container);
                continue;
            }
            void renderMermaidDiagrams(container);
        }
    });
    themeObserver.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ['data-theme']
    });
}

export function renderMermaidDiagrams(container) {
    if (!container) return Promise.resolve();
    const generation = nextGeneration(container);
    renderQueue = renderQueue
        .then(() => runRender(container, generation))
        .catch(() => {});
    return renderQueue;
}

export function clearMermaidDiagrams(container) {
    if (!container) return;
    nextGeneration(container);
    clearStyleSheet(container);
    activeContainers.delete(container);
}
