import { expect, test } from '@playwright/test';

test('sign in reaches the machine board', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Email').fill('admin@imake.local');
  await page.getByLabel('Password').fill('ChangeMe123!');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { name: 'Machine board' })).toBeVisible();
});
