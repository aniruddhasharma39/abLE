import fs from 'node:fs';
import path from 'node:path';
import { test, expect, type Page } from '@playwright/test';


const SCREENSHOT_DIR =
  'C:\\Users\\KRISHNA KHIRBADODIYA\\.gemini\\antigravity\\brain\\8e0241a7-f17d-4950-9911-706e874cd5c9\\scratch';

function ensureScreenshotDir() {
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
}

// Minimal valid 1x1 PNG buffer
const TINY_PNG = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082',
  'hex',
);

// Minimal JPEG with an APP1 EXIF segment containing "Exif\0\0GPS_TEST_26.9124N_75.7873E"
function makeJpegWithExifGps(): Buffer {
  const soi = Buffer.from([0xff, 0xd8]);
  const exifPayload = Buffer.from('Exif\0\0MM\x00*\x00\x00\x00\x08GPS_TEST_26.9124N_75.7873E');
  const app1Len = exifPayload.length + 2;
  const app1 = Buffer.concat([
    Buffer.from([0xff, 0xe1, (app1Len >> 8) & 0xff, app1Len & 0xff]),
    exifPayload,
  ]);
  // Minimal SOF0 + DHT/SOS-like trailing bytes + EOI
  const body = Buffer.from([
    0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00,
    0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f, 0x00, 0x7f, 0xff, 0xd9,
  ]);
  return Buffer.concat([soi, app1, body]);
}

async function loginAsApprovedSeller(page: Page) {
  await page.goto('/login');
  await page.getByLabel('Email address').fill('seller-approved@divyang-marketplace.local');
  await page.getByLabel('Password').fill('SellerPassword123!');
  // Solve accessible math captcha if present
  const captchaLabel = page.locator('label[for="login-captcha"]');
  if (await captchaLabel.isVisible().catch(() => false)) {
    const text = (await captchaLabel.textContent()) ?? '';
    const m = text.match(/(\d+)\s*\+\s*(\d+)/);
    if (m) {
      const ans = Number(m[1]) + Number(m[2]);
      await page.locator('#login-captcha').fill(String(ans));
    }
  }
  await page.getByRole('button', { name: 'Log In', exact: true }).click();
  await page.waitForFunction(() => Boolean(window.localStorage.getItem('divyang_token')), { timeout: 10000 });
}

test.describe.serial('Phase 3 Group 1 — Seller Profile Creation, Gallery & Media (T3-01..T3-06)', () => {
  test.skip(Boolean(process.env.CI), 'Requires live backend and PostgreSQL');
  test.beforeAll(() => {
    ensureScreenshotDir();
  });

  test('T3-01: Complete Seller Profile & Publish at /s/<slug>', async ({ page }) => {
    await loginAsApprovedSeller(page);
    await page.goto('/seller/profile');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

    const slug = `approved-artisan-${Date.now().toString().slice(-5)}`;
    await page.locator('#prof-headline').fill('Handwoven Bamboo & Tactile Crafts');
    await page.locator('#prof-bio').fill('Creating accessible handmade bamboo decor and corporate gift sets in Jaipur.');
    await page.locator('#prof-tags').fill('Bamboo, Handicrafts, Corporate Gifts');
    await page.locator('#prof-city').fill('Jaipur');
    await page.locator('#prof-state').fill('Rajasthan');
    await page.locator('#prof-years').fill('8');
    await page.locator('#prof-availability').selectOption('AVAILABLE');
    await page.getByRole('button', { name: 'Save Profile' }).click();
    await expect(page.getByRole('status')).toContainText(/saved/i);

    await page.locator('#prof-slug').fill(slug);
    await page.getByRole('button', { name: 'Save URL Slug' }).click();
    await expect(page.getByRole('status')).toContainText(/saved/i);

    // Upload Cover Banner, Profile Photo, and 3 Portfolio Gallery images with alt text
    const uploads: Array<{ kind: 'COVER' | 'PHOTO' | 'GALLERY'; alt: string; file: string }> = [
      { kind: 'COVER', alt: 'Bamboo workshop cover banner', file: 'cover.png' },
      { kind: 'PHOTO', alt: 'Artisan portrait photo', file: 'photo.png' },
      { kind: 'GALLERY', alt: 'Woven bamboo basket set', file: 'gal1.png' },
      { kind: 'GALLERY', alt: 'Handcrafted bamboo lamp', file: 'gal2.png' },
      { kind: 'GALLERY', alt: 'Eco friendly corporate hamper', file: 'gal3.png' },
    ];
    for (const u of uploads) {
      await page.locator('#media-kind').selectOption(u.kind);
      await page.locator('#media-upload-alt').fill(u.alt);
      const [uploadRes] = await Promise.all([
        page.waitForResponse((r) => r.url().includes('/seller/media/images')),
        page.locator('#media-file').setInputFiles({
          name: u.file,
          mimeType: 'image/png',
          buffer: TINY_PNG,
        }),
      ]);
      if (uploadRes.status() !== 201) {
        console.log('UPLOAD REQ:', uploadRes.request().postData(), 'RES:', await uploadRes.text());
      }
      expect(uploadRes.status()).toBe(201);
      await expect(page.locator(`img[alt="${u.alt}"]`)).toBeVisible({ timeout: 10000 });
    }

    await page.getByRole('button', { name: 'Publish Public Profile' }).click();
    await expect(page.getByRole('link', { name: 'View Public Profile' })).toBeVisible({ timeout: 10000 });
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 't3-01-editor.png'), fullPage: true });

    await page.goto(`/s/${slug}`);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByText('Handwoven Bamboo & Tactile Crafts')).toBeVisible();
    await expect(page.getByText('8 years experience')).toBeVisible();
    await expect(page.getByText('●')).toBeVisible();
    await expect(page.getByText('Available')).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 't3-01-public.png'), fullPage: true });
  });

  test('T3-02: Required Image Alt Text blocks publishing and offers editable suggestion', async ({ page }) => {
    await loginAsApprovedSeller(page);
    await page.goto('/seller/profile');

    // Upload an image without alt text
    await page.locator('#media-kind').selectOption('GALLERY');
    await page.locator('#media-upload-alt').fill('');
    await page.locator('#media-file').setInputFiles({
      name: 'no-alt-sample.png',
      mimeType: 'image/png',
      buffer: TINY_PNG,
    });
    await expect(page.getByRole('button', { name: 'Use Suggested Alt Text' }).first()).toBeVisible({ timeout: 10000 });

    // Try to publish -> blocked
    await page.getByRole('button', { name: 'Publish Public Profile' }).click();
    await expect(page.locator('.error-summary')).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 't3-02-blocked.png'), fullPage: true });

    // Use editable suggestion and save alt text, then publish
    await page.getByRole('button', { name: 'Use Suggested Alt Text' }).first().click();
    await page.getByRole('button', { name: 'Save Alt Text' }).first().click();
    await expect(page.getByRole('status')).toContainText(/saved/i);

    await page.getByRole('button', { name: 'Publish Public Profile' }).click();
    await expect(page.getByRole('link', { name: 'View Public Profile' })).toBeVisible({ timeout: 10000 });
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 't3-02-published.png'), fullPage: true });
  });

  test('T3-03: EXIF GPS Removal strips GPS/APP1 metadata from uploaded JPEG', async ({ page }) => {
    await loginAsApprovedSeller(page);
    await page.goto('/seller/profile');

    const gpsJpeg = makeJpegWithExifGps();
    expect(gpsJpeg.toString('ascii')).toContain('GPS_TEST_26.9124N_75.7873E');

    await page.locator('#media-kind').selectOption('GALLERY');
    await page.locator('#media-upload-alt').fill('Phone photo with GPS stripped');
    const [gpsRes] = await Promise.all([
      page.waitForResponse((r) => r.url().includes('/seller/media/images')),
      page.locator('#media-file').setInputFiles({
        name: 'phone-gps.jpg',
        mimeType: 'image/jpeg',
        buffer: gpsJpeg,
      }),
    ]);
    expect(gpsRes.status()).toBe(201);
    await expect(page.locator('img[alt="Phone photo with GPS stripped"]')).toBeVisible({ timeout: 10000 });

    // Fetch stored image via /api/media/:id
    const token = await page.evaluate(() => window.localStorage.getItem('divyang_token'));
    const profRes = await page.request.get('http://localhost:4000/api/seller/profile', {
      headers: { Authorization: `Bearer ${token}` },
    });
    const profData = await profRes.json();
    const gpsItem = profData.media.find((m: { altText: string }) => m.altText === 'Phone photo with GPS stripped');
    expect(gpsItem).toBeTruthy();

    const imgRes = await page.request.get(`http://localhost:4000${gpsItem.url}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(imgRes.status()).toBe(200);
    const downloadedBuf = Buffer.from(await imgRes.body());
    expect(downloadedBuf.toString('ascii')).not.toContain('GPS_TEST');
    expect(downloadedBuf.toString('ascii')).not.toContain('Exif');
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 't3-03-exif-stripped.png'), fullPage: true });
  });

  test('T3-04: Allowed YouTube link (click-to-play, no autoplay) and rejected unsupported URL', async ({ page }) => {
    await loginAsApprovedSeller(page);
    await page.goto('/seller/profile');

    // Add valid YouTube link
    await page.locator('#embed-url').fill('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
    await page.locator('#embed-title').fill('Craft Demonstration Video');
    await page.locator('#embed-transcript').fill('https://example.com/transcript.txt');
    await page.getByRole('button', { name: 'Add Media Link' }).click();
    await expect(page.getByText('Craft Demonstration Video')).toBeVisible({ timeout: 10000 });

    // Add unsupported website URL -> rejected with clear reason
    await page.locator('#embed-url').fill('https://evil-unknown-site.example.com/video.mp4');
    await page.locator('#embed-title').fill('Unsupported Site');
    await page.getByRole('button', { name: 'Add Media Link' }).click();
    await expect(page.locator('.error-summary')).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 't3-04-rejected-url.png'), fullPage: true });

    // View public profile and verify click-to-play (no iframe until clicked, no autoplay)
    const token = await page.evaluate(() => window.localStorage.getItem('divyang_token'));
    const profRes = await page.request.get('http://localhost:4000/api/seller/profile', {
      headers: { Authorization: `Bearer ${token}` },
    });
    const profData = await profRes.json();
    await page.goto(`/s/${profData.profile.slug}`);

    const playBtn = page.getByRole('button', { name: 'Load & Play Media' }).first();
    await expect(playBtn).toBeVisible();
    expect(await page.locator('iframe').count()).toBe(0);

    await playBtn.click();
    const iframe = page.locator('iframe').first();
    await expect(iframe).toBeVisible();
    const src = await iframe.getAttribute('src');
    expect(src).toContain('youtube-nocookie.com');
    expect(src).not.toContain('autoplay=1');
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 't3-04-click-to-play.png'), fullPage: true });
  });

  test('T3-05: Missing Video Transcript shows warning without blocking publish', async ({ page }) => {
    await loginAsApprovedSeller(page);
    await page.goto('/seller/profile');

    await page.locator('#embed-url').fill('https://vimeo.com/123456789');
    await page.locator('#embed-title').fill('Vimeo Showcase Without Transcript');
    await page.locator('#embed-transcript').fill('');
    await page.getByRole('button', { name: 'Add Media Link' }).click();

    await expect(page.getByText(/transcript/i).first()).toBeVisible({ timeout: 10000 });
    await page.getByRole('button', { name: 'Publish Public Profile' }).click();
    await expect(page.getByRole('link', { name: 'View Public Profile' })).toBeVisible({ timeout: 10000 });
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 't3-05-transcript-warning.png'), fullPage: true });
  });

  test('T3-06: Gallery Reordering Without Mouse announces new position via aria-live', async ({ page }) => {
    await loginAsApprovedSeller(page);
    await page.goto('/seller/profile');

    const moveDownBtn = page.getByRole('button', { name: 'Move Down' }).first();
    await expect(moveDownBtn).toBeVisible();
    await moveDownBtn.focus();
    await page.keyboard.press('Enter');

    const liveRegion = page.locator('[aria-live="polite"]');
    await expect(liveRegion).toContainText(/Moved .* to position 2 of/i);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 't3-06-reordered.png'), fullPage: true });
  });
});
