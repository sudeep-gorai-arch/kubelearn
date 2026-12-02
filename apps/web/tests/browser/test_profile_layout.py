"""Run with Python Playwright against a running KubeLearn frontend."""
import os
import unittest

from playwright.sync_api import sync_playwright


class ProfileLayoutTest(unittest.TestCase):
    def test_loading_identity_fits_viewport(self):
        base_url = os.environ.get("KUBELEARN_BASE_URL", "http://localhost:3000")
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch(
                executable_path=os.environ.get("CHROMIUM_EXECUTABLE") or None
            )
            try:
                page = browser.new_page()
                # Keep the core profile request pending while measuring the skeleton.
                pending_reads = []
                page.route("**/me/dashboard/core", lambda route: pending_reads.append(route))
                page.goto(base_url.rstrip("/") + "/profile", wait_until="domcontentloaded")
                placeholder = page.locator(".dashboard-identity-placeholder")
                placeholder.wait_for(state="visible")
                for width, height in [(360, 800), (390, 844), (768, 1024)]:
                    with self.subTest(width=width):
                        page.set_viewport_size({"width": width, "height": height})
                        self.assertTrue(placeholder.is_visible())
                        actual = page.evaluate("document.documentElement.scrollWidth")
                        self.assertLessEqual(actual, width)
                for request in pending_reads:
                    request.abort()
            finally:
                browser.close()


if __name__ == "__main__":
    unittest.main()
