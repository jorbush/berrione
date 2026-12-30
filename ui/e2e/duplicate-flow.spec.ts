import { expect, test } from '@playwright/test';

const E2E_API_URL = `http://127.0.0.1:${process.env.E2E_SERVER_PORT ?? '14321'}`;

test.beforeEach(async ({ request }) => {
  const res = await request.post(`${E2E_API_URL}/api/reset`);
  expect(res.ok()).toBeTruthy();
});

test.describe('Berrione Multi-Source Duplicate Finder E2E', () => {
  test('scans Computer, USB drive, and Google Drive and identifies exact duplicates', async ({
    page,
  }) => {
    await page.goto('/');

    // Sidebar bootstraps with Computer folder, USB SANDISK_64G, and connected Google Drive.
    await expect(page.getByTestId('local-folder-item')).toHaveCount(1);
    await expect(page.getByTestId('usb-volume-SANDISK_64G')).toBeVisible();
    await expect(page.getByTestId('include-gdrive-checkbox')).toBeChecked();

    // Start multi-source scan against real Rust engine + mock Google Drive API v3.
    await page.getByTestId('start-scan-btn').click();

    // Expect 3 exact duplicate groups:
    // 1) Q4-Financial-Report.pdf (Computer + USB + Google Drive via SHA-256)
    // 2) alps-sunset.jpg (Computer + USB via BLAKE3; graded copy excluded!)
    // 3) design-assets-v1.zip (Google Drive only via SHA-256)
    await expect(page.getByTestId('kpi-group-count')).toHaveText('3');
    await expect(page.getByTestId('duplicate-group')).toHaveCount(3);
    await expect(page.getByTestId('duplicate-file-Q4-Financial-Report.pdf')).toBeVisible();
    await expect(page.getByTestId('duplicate-file-Q4-Financial-Report-cloud.pdf')).toBeVisible();
    await expect(page.getByTestId('duplicate-file-alps-sunset-usb.jpg')).toBeVisible();
    // Edited photo with identical size & head/tail bytes must NOT appear.
    await expect(page.getByTestId('duplicate-file-alps-sunset-graded.jpg')).toHaveCount(0);

    // Filter to cross-source groups only -> 2 groups (3-way report + Computer/USB photo).
    await page.getByTestId('filter-cross_source').click();
    await expect(page.getByTestId('duplicate-group')).toHaveCount(2);

    // Filter to Google Drive -> 2 groups (3-way report + Drive-only zip).
    await page.getByTestId('filter-google_drive').click();
    await expect(page.getByTestId('duplicate-group')).toHaveCount(2);
  });

  test('smart-selects redundant copies, trashes them across USB and Drive, and verifies rescan is clean', async ({
    page,
  }) => {
    await page.goto('/');
    await page.getByTestId('start-scan-btn').click();
    await expect(page.getByTestId('duplicate-group')).toHaveCount(3);

    // Apply Smart Select (default: Keep Computer copy / prefer local).
    await page.getByTestId('smart-select-btn').click();

    // 4 redundant files should be selected (USB+Drive for Q4 report, USB for photo, 1 Drive zip).
    await expect(page.getByTestId('review-cleanup-btn')).toContainText('Clean selected (4)');
    await expect(page.getByTestId('unsafe-all-copies-banner')).toHaveCount(0);

    // Open confirmation modal and execute Trash cleanup.
    await page.getByTestId('review-cleanup-btn').click();
    await expect(page.getByTestId('delete-confirm-modal')).toBeVisible();
    await page.getByTestId('confirm-delete-btn').click();

    // Verify success banner and zero remaining duplicate groups.
    await expect(page.getByTestId('status-banner')).toContainText('Moved to trash: 4 files');
    await expect(page.getByTestId('kpi-group-count')).toHaveText('0');

    // Re-scan disk + mock Google Drive to prove deletions persisted on both filesystem and Drive API.
    await page.getByTestId('start-scan-btn').click();
    await expect(page.getByTestId('kpi-group-count')).toHaveText('0');
    await expect(page.getByTestId('duplicate-group')).toHaveCount(0);
  });

  test('last-copy protection blocks deleting every copy in a duplicate group unless overridden', async ({
    page,
  }) => {
    await page.goto('/');
    await page.getByTestId('start-scan-btn').click();
    await expect(page.getByTestId('duplicate-group')).toHaveCount(3);

    // Check BOTH copies in the Drive-only zip group.
    await page.getByTestId('duplicate-file-design-assets-v1.zip').getByRole('checkbox').check();
    await page
      .getByTestId('duplicate-file-design-assets-v1-copy.zip')
      .getByRole('checkbox')
      .check();

    await expect(page.getByTestId('unsafe-all-copies-banner')).toBeVisible();

    await page.getByTestId('review-cleanup-btn').click();
    await expect(page.getByTestId('guardrail-warning')).toBeVisible();
    await expect(page.getByTestId('confirm-delete-btn')).toBeDisabled();

    // Explicitly opting into the guardrail override unlocks deletion.
    await page.getByTestId('override-guardrail-checkbox').check();
    await expect(page.getByTestId('confirm-delete-btn')).toBeEnabled();
  });

  test('switches dark/light theme and EN/ES/CA languages in Settings and persists across reload', async ({
    page,
  }) => {
    await page.goto('/');

    // Open Settings modal from sidebar footer.
    await page.getByTestId('open-settings-btn').click();
    await expect(page.getByTestId('settings-modal')).toBeVisible();

    // Switch to Light theme.
    await page.getByTestId('theme-option-light').click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');

    // Switch to Spanish (es) and verify live modal + UI labels.
    await page.getByTestId('lang-option-es').click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'es');
    await expect(page.getByRole('heading', { name: 'Ajustes' })).toBeVisible();

    // Switch to Catalan (ca) and close Settings.
    await page.getByTestId('lang-option-ca').click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'ca');
    await expect(page.getByRole('heading', { name: 'Configuració' })).toBeVisible();
    await page.getByTestId('settings-done-btn').click();
    await expect(page.getByTestId('settings-modal')).toHaveCount(0);

    // Verify main app updated to Catalan.
    await expect(page.getByTestId('start-scan-btn')).toContainText('Cercar duplicats');

    // Reload and verify theme & language persisted.
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await expect(page.locator('html')).toHaveAttribute('lang', 'ca');
    await expect(page.getByTestId('start-scan-btn')).toContainText('Cercar duplicats');
  });
});
