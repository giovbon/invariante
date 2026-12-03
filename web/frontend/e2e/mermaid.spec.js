import { test, expect } from '@playwright/test';
import { createNote, uniqueTitle } from './helpers.js';

test('renders mermaid fences as diagrams without CSP violations', async ({ page, request }) => {
    const title = uniqueTitle('Diagrama Mermaid');
    const content = [
        '# Fluxo',
        '',
        '```mermaid',
        'graph TD',
        // `<br/>` becomes an HTML `<br>` inside Mermaid's <foreignObject>,
        // which is valid HTML but not well-formed XML.
        '  A[Início] --> B{Decisão<br/>rápida}',
        '  B -->|Sim| C[Fim]',
        '```'
    ].join('\n');
    const note = await createNote(request, { title, content });

    await page.addInitScript(() => {
        window.__cspViolations = [];
        document.addEventListener('securitypolicyviolation', event => {
            window.__cspViolations.push(`${event.violatedDirective} ${event.blockedURI}`);
        });
    });
    await page.goto(`/?note=${note.id}`);

    await expect(page.locator('#noteTitle')).toHaveValue(title);
    const diagram = page.locator('#markdownPreview .mermaid-block .mermaid-diagram svg');
    await expect(diagram).toBeVisible();
    await expect(page.locator('#markdownPreview .mermaid-diagram .nodeLabel', { hasText: 'Início' }))
        .toBeVisible();
    await expect(page.locator('#markdownPreview .mermaid-diagram .nodeLabel', { hasText: 'Decisão' }))
        .toBeVisible();
    await expect(page.locator('#markdownPreview pre > code.language-mermaid')).toBeHidden();

    expect(await page.evaluate(() => window.__cspViolations)).toEqual([]);

    // Switching themes re-renders the diagram with Mermaid's matching theme.
    const diagramId = await diagram.getAttribute('id');
    await page.locator('#themeToggle').click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await expect(diagram).not.toHaveAttribute('id', diagramId);
    await expect(page.locator('#markdownPreview .mermaid-diagram .nodeLabel', { hasText: 'Início' }))
        .toBeVisible();

    // Editing the fence updates the rendered diagram.
    const updated = content.replace('A[Início]', 'A[Começo]');
    await page.locator('#noteContent').fill(updated);
    await expect(page.locator('#markdownPreview .mermaid-diagram .nodeLabel', { hasText: 'Começo' }))
        .toBeVisible();
    await expect(page.locator('#markdownPreview .mermaid-diagram .nodeLabel', { hasText: 'Início' }))
        .toHaveCount(0);

    // Invalid syntax keeps the source visible and reports the error instead of
    // breaking the rest of the preview.
    await page.locator('#noteContent').fill('# Fluxo\n\n```mermaid\nnot a diagram\n```');
    await expect(page.locator('#markdownPreview .mermaid-error')).toBeVisible();
    await expect(page.locator('#markdownPreview .mermaid-error')).toContainText('Não foi possível renderizar');
    await expect(page.locator('#markdownPreview h1')).toHaveText('Fluxo');
    await expect(page.locator('#markdownPreview pre > code.language-mermaid')).toBeVisible();

    expect(await page.evaluate(() => window.__cspViolations)).toEqual([]);
});

test('renders the mermaid example inside the help dialog', async ({ page }) => {
    await page.addInitScript(() => {
        window.__cspViolations = [];
        document.addEventListener('securitypolicyviolation', event => {
            window.__cspViolations.push(`${event.violatedDirective} ${event.blockedURI}`);
        });
    });
    await page.goto('/');
    await page.locator('#helpButton').click();

    await expect(page.locator('#helpDialog')).toBeVisible();
    const example = page.locator('#helpContent .mermaid-diagram svg');
    await expect(example).toBeVisible();
    await expect(page.locator('#helpContent .mermaid-diagram .nodeLabel', { hasText: 'Início' }))
        .toBeVisible();
    expect(await page.evaluate(() => window.__cspViolations)).toEqual([]);
});
