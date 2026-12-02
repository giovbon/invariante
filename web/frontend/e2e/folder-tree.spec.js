import { test, expect } from '@playwright/test';
import { createNote, uniqueTitle } from './helpers.js';

test('creates, renames and deletes a folder from the explorer', async ({ page }) => {
    const name = uniqueTitle('Pasta E2E');
    const renamed = `${name} renomeada`;
    await page.goto('/');

    page.once('dialog', dialog => dialog.accept(name));
    await page.locator('#workspacePanel [data-create-folder]').click({ force: true });
    const folderButton = page.locator(`#workspacePanel [data-folder="${name}"]`);
    await expect(folderButton).toBeVisible();

    page.once('dialog', dialog => dialog.accept(renamed));
    await folderButton.hover();
    await page.locator(`#workspacePanel [data-rename-folder="${name}"]`).click({ force: true });
    const renamedButton = page.locator(`#workspacePanel [data-folder="${renamed}"]`);
    await expect(renamedButton).toBeVisible();

    page.once('dialog', dialog => dialog.accept());
    await renamedButton.hover();
    await page.locator(`#workspacePanel [data-delete-folder="${renamed}"]`).click({ force: true });
    await expect(page.locator(`#workspacePanel [data-folder="${renamed}"]`)).toHaveCount(0);
});

test('expands and collapses folders in place', async ({ page, request }) => {
    const firstFolder = uniqueTitle('Pasta A');
    const secondFolder = uniqueTitle('Pasta B');
    const firstNote = await createNote(request, {
        title: uniqueTitle('Nota A'),
        folder: firstFolder,
        content: 'Primeira.'
    });
    const secondNote = await createNote(request, {
        title: uniqueTitle('Nota B'),
        folder: secondFolder,
        content: 'Segunda.'
    });

    await page.goto('/');
    const firstToggle = page.locator(`[data-toggle-folder="${firstFolder}"]`);
    const secondToggle = page.locator(`[data-toggle-folder="${secondFolder}"]`);
    await firstToggle.click();
    await secondToggle.click();

    const firstRow = page.locator(`[data-tree-note="${firstNote.id}"]`);
    const secondRow = page.locator(`[data-tree-note="${secondNote.id}"]`);
    await expect(firstRow).toBeVisible();
    await expect(secondRow).toBeVisible();

    await firstToggle.click();
    await expect(firstRow).toHaveCount(0);
    await expect(secondRow).toBeVisible();

    await firstToggle.click();
    await expect(firstRow).toBeVisible();
    await expect(secondRow).toBeVisible();
});

test('reveals and highlights the open note in the explorer', async ({ page, request }) => {
    const parent = uniqueTitle('Pasta pai');
    const child = `${parent}/${uniqueTitle('Pasta filha')}`;
    const title = uniqueTitle('Nota revelada');
    const note = await createNote(request, { title, folder: child, content: 'Conteúdo.' });

    await page.goto(`/?note=${note.id}`);
    await expect(page.locator('#noteTitle')).toHaveValue(title);

    const parentToggle = page.locator(`[data-toggle-folder="${parent}"]`);
    const childToggle = page.locator(`[data-toggle-folder="${child}"]`);
    const active = page.locator(`[data-tree-note="${note.id}"]`);
    await expect(parentToggle).toHaveAttribute('aria-expanded', 'true');
    await expect(childToggle).toHaveAttribute('aria-expanded', 'true');
    await expect(active).toBeVisible();
    await expect(active).toHaveClass(/is-active/);
    await expect(active).toHaveAttribute('aria-current', 'page');
    await expect(page.locator('.tree-note.is-active')).toHaveCount(1);

    // Leaving the editor clears the highlight and reopening from the list
    // restores it without collapsing the folder again.
    await page.locator('#homeButton').click();
    await expect(page.locator('#searchView')).toBeVisible();
    await expect(page.locator('.tree-note.is-active')).toHaveCount(0);
    await expect(childToggle).toHaveAttribute('aria-expanded', 'true');

    await page.locator('#searchInput').fill(title);
    const card = page.locator(`#notesList [data-note-id="${note.id}"]`);
    await expect(card).toBeVisible();
    await card.locator('[data-action="open"]').click();
    await expect(page.locator('#noteTitle')).toHaveValue(title);
    // Clicking outside the sidebar closes it; opening Files must reveal the
    // note already expanded and highlighted from the stored editor state.
    await page.locator('.rail-button[data-panel="files"]').click();
    await expect(active).toBeVisible();
    await expect(active).toHaveClass(/is-active/);
    await expect(active).toHaveAttribute('aria-current', 'page');
});

test('re-expands the root group when a root note is opened', async ({ page, request }) => {
    const title = uniqueTitle('Nota sem pasta');
    const note = await createNote(request, { title, content: 'Na raiz.' });

    await page.goto('/');
    const rootToggle = page.locator('[data-toggle-folder=""]');
    await rootToggle.click();
    await expect(rootToggle).toHaveAttribute('aria-expanded', 'false');

    await page.locator('#searchInput').fill(title);
    const card = page.locator(`#notesList [data-note-id="${note.id}"]`);
    await expect(card).toBeVisible();
    await card.locator('[data-action="open"]').click();
    await expect(page.locator('#noteTitle')).toHaveValue(title);

    await page.locator('.rail-button[data-panel="files"]').click();
    await expect(rootToggle).toHaveAttribute('aria-expanded', 'true');
    const active = page.locator(`[data-tree-note="${note.id}"]`);
    await expect(active).toBeVisible();
    await expect(active).toHaveClass(/is-active/);
});
