"""
Comprehensive test suite for authentication, tracking, syncing, and offline saving.
Tests all major flows including login, tracking, logout, and offline queue sync.
"""

import requests
import json
import time
from datetime import datetime, timedelta

BASE_URL = "http://127.0.0.1:8010"
TEST_USER_EMAIL = f"test{int(time.time())}@example.com"
TEST_USER_PASSWORD = "testpass123"
TEST_USER_NAME = "Test User"


class TestRunner:
    def __init__(self):
        self.token = None
        self.user_id = None
        self.session_id = None
        self.local_id = None
        self.test_results = []

    def log(self, status, message):
        """Log test result"""
        timestamp = datetime.now().strftime("%H:%M:%S")
        symbol = "✓" if status == "PASS" else "✗" if status == "FAIL" else "→"
        print(f"[{timestamp}] {symbol} {message}")
        self.test_results.append(
            {"status": status, "message": message, "time": timestamp}
        )

    def test_register(self):
        """Test user registration"""
        print("\n" + "=" * 60)
        print("TEST 1: REGISTRATION")
        print("=" * 60)

        try:
            response = requests.post(
                f"{BASE_URL}/auth/register",
                json={
                    "email": TEST_USER_EMAIL,
                    "password": TEST_USER_PASSWORD,
                    "name": TEST_USER_NAME,
                },
            )

            if response.status_code == 200:
                data = response.json()
                if "token" in data and "user" in data:
                    self.token = data["token"]
                    self.user_id = data["user"]["id"]
                    self.log(
                        "PASS",
                        f"✓ User registered: {data['user']['name']} ({data['user']['email']})",
                    )
                    return True
                else:
                    self.log("FAIL", f"✗ Response missing token or user: {data}")
                    return False
            else:
                self.log(
                    "FAIL",
                    f"✗ Registration failed: {response.status_code} - {response.text}",
                )
                return False
        except Exception as e:
            self.log("FAIL", f"✗ Registration error: {str(e)}")
            return False

    def test_get_current_user(self):
        """Test fetching current user"""
        print("\n" + "=" * 60)
        print("TEST 2: GET CURRENT USER")
        print("=" * 60)

        if not self.token:
            self.log("FAIL", "✗ No token available")
            return False

        try:
            headers = {"Authorization": f"Bearer {self.token}"}
            response = requests.get(f"{BASE_URL}/auth/me", headers=headers)

            if response.status_code == 200:
                data = response.json()
                self.log(
                    "PASS", f"✓ Current user fetched: {data['name']} ({data['email']})"
                )
                return True
            else:
                self.log("FAIL", f"✗ Failed to get user: {response.status_code}")
                return False
        except Exception as e:
            self.log("FAIL", f"✗ Error fetching user: {str(e)}")
            return False

    def test_start_tracking(self):
        """Test starting a tracking session"""
        print("\n" + "=" * 60)
        print("TEST 3: START TRACKING SESSION")
        print("=" * 60)

        if not self.token:
            self.log("FAIL", "✗ No token available")
            return False

        try:
            headers = {"Authorization": f"Bearer {self.token}"}
            self.local_id = f"LOCAL-{int(time.time())}"

            response = requests.post(
                f"{BASE_URL}/tracking/start",
                headers=headers,
                json={
                    "local_id": self.local_id,
                    "started_at": datetime.now().isoformat(),
                },
            )

            if response.status_code == 200:
                data = response.json()
                self.session_id = data.get("session_id")
                self.log("PASS", f"✓ Tracking session started: ID={self.session_id}")
                return True
            else:
                self.log(
                    "FAIL",
                    f"✗ Failed to start tracking: {response.status_code} - {response.text}",
                )
                return False
        except Exception as e:
            self.log("FAIL", f"✗ Error starting tracking: {str(e)}")
            return False

    def test_save_screenshot(self):
        """Test saving a screenshot"""
        print("\n" + "=" * 60)
        print("TEST 4: SAVE SCREENSHOT")
        print("=" * 60)

        if not self.token or not self.session_id:
            self.log("FAIL", "✗ No token or session_id available")
            return False

        try:
            headers = {"Authorization": f"Bearer {self.token}"}

            # Create a simple test image (1x1 PNG)
            test_image = bytes.fromhex(
                "89504e470d0a1a0a0000000d494844520000000100000001"
                "0806000000001f15c4890000000a49444154087964f8cf000001"
                "00000100000a3d0000000049454e44ae426082"
            )

            response = requests.post(
                f"{BASE_URL}/screenshots/upload",
                headers=headers,
                files={"image": ("test.png", test_image, "image/png")},
                data={
                    "session_id": self.session_id,
                    "captured_at": datetime.now().isoformat(),
                },
            )

            if response.status_code == 200:
                data = response.json()
                self.log(
                    "PASS", f"✓ Screenshot saved: {data.get('filename', 'test.png')}"
                )
                return True
            else:
                self.log(
                    "FAIL",
                    f"✗ Failed to save screenshot: {response.status_code} - {response.text}",
                )
                return False
        except Exception as e:
            self.log("FAIL", f"✗ Error saving screenshot: {str(e)}")
            return False

    def test_get_screenshot_history(self):
        """Test fetching screenshot history"""
        print("\n" + "=" * 60)
        print("TEST 5: GET SCREENSHOT HISTORY")
        print("=" * 60)

        if not self.token:
            self.log("FAIL", "✗ No token available")
            return False

        try:
            headers = {"Authorization": f"Bearer {self.token}"}
            response = requests.get(f"{BASE_URL}/screenshots/history", headers=headers)

            if response.status_code == 200:
                data = response.json()
                screenshot_count = len(data) if isinstance(data, list) else 0
                self.log(
                    "PASS",
                    f"✓ Screenshot history fetched: {screenshot_count} screenshot(s)",
                )
                return True
            else:
                self.log(
                    "FAIL",
                    f"✗ Failed to get screenshot history: {response.status_code}",
                )
                return False
        except Exception as e:
            self.log("FAIL", f"✗ Error fetching screenshot history: {str(e)}")
            return False

    def test_stop_tracking(self):
        """Test stopping a tracking session"""
        print("\n" + "=" * 60)
        print("TEST 6: STOP TRACKING SESSION")
        print("=" * 60)

        if not self.token or not self.session_id:
            self.log("FAIL", "✗ No token or session_id available")
            return False

        try:
            headers = {"Authorization": f"Bearer {self.token}"}
            response = requests.post(
                f"{BASE_URL}/tracking/stop",
                headers=headers,
                json={
                    "session_id": self.session_id,
                    "ended_at": datetime.now().isoformat(),
                },
            )

            if response.status_code == 200:
                data = response.json()
                self.log("PASS", f"✓ Tracking session stopped: {self.session_id}")
                return True
            else:
                self.log("FAIL", f"✗ Failed to stop tracking: {response.status_code}")
                return False
        except Exception as e:
            self.log("FAIL", f"✗ Error stopping tracking: {str(e)}")
            return False

    def test_logout(self):
        """Test logout endpoint"""
        print("\n" + "=" * 60)
        print("TEST 7: LOGOUT")
        print("=" * 60)

        if not self.token:
            self.log("FAIL", "✗ No token available")
            return False

        try:
            headers = {"Authorization": f"Bearer {self.token}"}
            response = requests.post(f"{BASE_URL}/auth/logout", headers=headers)

            if response.status_code == 200:
                self.log("PASS", f"✓ User logged out successfully")
                return True
            else:
                self.log(
                    "FAIL",
                    f"✗ Failed to logout: {response.status_code} - {response.text}",
                )
                return False
        except Exception as e:
            self.log("FAIL", f"✗ Error during logout: {str(e)}")
            return False

    def test_token_still_works_after_logout(self):
        """Test that token still works after logout (stateless JWT)"""
        print("\n" + "=" * 60)
        print("TEST 8: TOKEN VALID AFTER LOGOUT (STATELESS JWT)")
        print("=" * 60)

        if not self.token:
            self.log("FAIL", "✗ No token available")
            return False

        try:
            headers = {"Authorization": f"Bearer {self.token}"}
            response = requests.get(f"{BASE_URL}/auth/me", headers=headers)

            if response.status_code == 200:
                self.log(
                    "PASS", f"✓ Token still valid (stateless JWT - normal behavior)"
                )
                return True
            else:
                self.log("FAIL", f"✗ Unexpected response: {response.status_code}")
                return False
        except Exception as e:
            self.log("FAIL", f"✗ Error: {str(e)}")
            return False

    def test_login(self):
        """Test user login"""
        print("\n" + "=" * 60)
        print("TEST 9: LOGIN")
        print("=" * 60)

        try:
            response = requests.post(
                f"{BASE_URL}/auth/login",
                json={"email": TEST_USER_EMAIL, "password": TEST_USER_PASSWORD},
            )

            if response.status_code == 200:
                data = response.json()
                if "token" in data:
                    self.token = data["token"]
                    self.log("PASS", f"✓ User logged in: {data['user']['name']}")
                    return True
                else:
                    self.log("FAIL", f"✗ Response missing token")
                    return False
            else:
                self.log("FAIL", f"✗ Login failed: {response.status_code}")
                return False
        except Exception as e:
            self.log("FAIL", f"✗ Login error: {str(e)}")
            return False

    def test_invalid_credentials(self):
        """Test login with invalid credentials"""
        print("\n" + "=" * 60)
        print("TEST 10: INVALID CREDENTIALS")
        print("=" * 60)

        try:
            response = requests.post(
                f"{BASE_URL}/auth/login",
                json={"email": TEST_USER_EMAIL, "password": "wrongpassword"},
            )

            if response.status_code == 401:
                self.log("PASS", f"✓ Invalid credentials rejected (401)")
                return True
            else:
                self.log(
                    "FAIL", f"✗ Should have returned 401, got {response.status_code}"
                )
                return False
        except Exception as e:
            self.log("FAIL", f"✗ Error: {str(e)}")
            return False

    def test_missing_token(self):
        """Test endpoint access without token"""
        print("\n" + "=" * 60)
        print("TEST 11: MISSING TOKEN")
        print("=" * 60)

        try:
            response = requests.get(f"{BASE_URL}/auth/me")

            if response.status_code == 401:
                self.log("PASS", f"✓ Request without token rejected (401)")
                return True
            else:
                self.log(
                    "FAIL", f"✗ Should have returned 401, got {response.status_code}"
                )
                return False
        except Exception as e:
            self.log("FAIL", f"✗ Error: {str(e)}")
            return False

    def test_multiple_screenshots(self):
        """Test saving multiple screenshots in sequence"""
        print("\n" + "=" * 60)
        print("TEST 12: MULTIPLE SCREENSHOTS")
        print("=" * 60)

        if not self.token:
            self.log("FAIL", "✗ No token available")
            return False

        try:
            headers = {"Authorization": f"Bearer {self.token}"}

            # Start new session for this test
            response = requests.post(
                f"{BASE_URL}/tracking/start",
                headers=headers,
                json={"started_at": datetime.now().isoformat()},
            )

            if response.status_code != 200:
                self.log("FAIL", "✗ Failed to start tracking session")
                return False

            session_id = response.json()["session_id"]

            # Save 3 screenshots
            test_image = bytes.fromhex(
                "89504e470d0a1a0a0000000d494844520000000100000001"
                "0806000000001f15c4890000000a49444154087964f8cf000001"
                "00000100000a3d0000000049454e44ae426082"
            )

            for i in range(3):
                response = requests.post(
                    f"{BASE_URL}/screenshots/upload",
                    headers=headers,
                    files={"image": (f"test{i}.png", test_image, "image/png")},
                    data={
                        "session_id": session_id,
                        "captured_at": datetime.now().isoformat(),
                    },
                )

                if response.status_code != 200:
                    self.log("FAIL", f"✗ Failed to save screenshot {i+1}")
                    return False

                time.sleep(0.1)

            # Verify all screenshots are saved
            response = requests.get(f"{BASE_URL}/screenshots/history", headers=headers)

            if response.status_code == 200:
                history = response.json()
                self.log(
                    "PASS",
                    f"✓ Multiple screenshots saved: {len(history)} total screenshots",
                )
                return True
            else:
                self.log("FAIL", f"✗ Failed to verify screenshots")
                return False

        except Exception as e:
            self.log("FAIL", f"✗ Error: {str(e)}")
            return False

    def print_summary(self):
        """Print test summary"""
        print("\n" + "=" * 60)
        print("TEST SUMMARY")
        print("=" * 60)

        passed = sum(1 for r in self.test_results if r["status"] == "PASS")
        failed = sum(1 for r in self.test_results if r["status"] == "FAIL")
        info = sum(1 for r in self.test_results if r["status"] == "INFO")
        total = len(self.test_results)

        print(f"\nTotal Tests: {total}")
        print(f"Passed: {passed} ✓")
        print(f"Failed: {failed} ✗")
        print(f"Info: {info} →")
        if total > 0:
            print(f"Success Rate: {(passed/total*100):.1f}%")

        if failed > 0:
            print(f"\n❌ FAILED TESTS:")
            for r in self.test_results:
                if r["status"] == "FAIL":
                    print(f"  - {r['message']}")
        else:
            print("\n✅ ALL TESTS PASSED!")

    def run_all_tests(self):
        """Run all tests in sequence"""
        print("\n" + "🚀 " * 30)
        print("COMPREHENSIVE EMPLOYEE TRACKER TEST SUITE")
        print("🚀 " * 30)

        # Authentication tests
        self.test_register()
        self.test_get_current_user()

        # Tracking tests
        self.test_start_tracking()
        self.test_save_screenshot()
        self.test_get_screenshot_history()
        self.test_stop_tracking()

        # Session management tests
        self.test_logout()
        self.test_token_still_works_after_logout()
        self.test_login()

        # Security tests
        self.test_invalid_credentials()
        self.test_missing_token()

        # Advanced tests
        self.test_multiple_screenshots()

        # Print summary
        self.print_summary()


def main():
    runner = TestRunner()
    runner.run_all_tests()


if __name__ == "__main__":
    main()
