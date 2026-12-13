import { test, expect } from '@playwright/test'
const USER = 'e2e/.auth/user.json'
const ADMIN = 'e2e/.auth/admin.json'

for (const path of ['/th/login', '/th/signup']) {
    test(`E2E-AUTH-07 signed-in user leaves ${path}`, async ({ browser }) => {
        const page = await (await browser.newContext({ storageState: USER })).newPage()
        await page.goto(path)
        await expect(page).not.toHaveURL(new RegExp(`${path}(\\?|$)`))
    })
}

for (const path of ['features', 'music', 'reports', 'support'].map((p) => `/th/admin/${p}`)) {
    test(`E2E-ADM-04 role=user cannot see ${path}`, async ({ browser }) => {
        const admin = await (await browser.newContext({ storageState: ADMIN })).newPage()
        await admin.goto(path)
        const h1 = admin.locator('h1').first()
        await expect(h1).toBeVisible() // control: แอดมินต้องเห็น
        const title = (await h1.innerText()).trim()

        const user = await (await browser.newContext({ storageState: USER })).newPage()
        await user.goto(path, { waitUntil: 'networkidle' })
        await expect(user.getByRole('heading', { name: title })).toHaveCount(0)
    })
}

test('control: user.json is really signed in', async ({ browser }) => {
    const page = await (await browser.newContext({ storageState: USER })).newPage()
    await page.goto('/th/settings/profile')
    await expect(page).toHaveURL(/\/th\/settings\/profile/)
})