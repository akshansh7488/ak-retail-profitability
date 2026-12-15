from django.contrib.auth import get_user_model
from pathlib import Path
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import Client, TestCase
from .models import Dataset

CSV = b"id,date,region,category,product,discount,quantity,sales,profit\n1,2025-01-01,East,Tech,Monitor,0.1,2,10000,-200"


class PrivateWorkspaceTests(TestCase):
    def test_account_save_reopen_and_isolation(self):
        password = "Example-test-secret-359"
        self.client.post("/signup/", {"username": "owner", "password1": password, "password2": password})
        self.assertEqual(self.client.get("/workspace/").status_code, 200)
        self.client.post("/workspace/", {"name": "January", "note": "Review returns", "loss_limit": "10",
                                         "file": SimpleUploadedFile("orders.csv", CSV)})
        saved = Dataset.objects.get()
        self.assertContains(self.client.get("/workspace/"), "Above loss threshold")
        url = f"/datasets/{saved.pk}/"
        self.client.post("/logout/")
        self.assertEqual(self.client.get(url).status_code, 302)
        other = Client()
        other.force_login(get_user_model().objects.create_user("other"))
        self.assertEqual(other.get(url).status_code, 404)
        self.assertEqual(other.post(url + "remove/").status_code, 404)
        self.client.post("/login/", {"username": "owner", "password": password})
        self.assertEqual(self.client.get(url).content, CSV)
        self.client.post(url + "remove/")
        self.assertFalse(Dataset.objects.exists())

    def test_excel_upload_is_saved_as_dashboard_csv(self):
        user = get_user_model().objects.create_user("excel_owner", password="Example-test-secret-359")
        self.client.force_login(user)
        fixture = Path(__file__).resolve().parent.parent / "tests/fixtures/retail.xlsx"
        with fixture.open("rb") as handle:
            response = self.client.post("/workspace/", {"name": "Workbook", "money_unit": "dollars",
                                                       "file": SimpleUploadedFile("retail.xlsx", handle.read())})
        self.assertEqual(response.status_code, 302)
        saved = Dataset.objects.get(owner=user)
        self.assertEqual(saved.order_count, 3)
        self.assertEqual(saved.loss_count, 2)
        self.assertIn('"O-1#row3"', saved.csv)
        self.assertIn('"2050"', saved.csv)
        self.assertContains(self.client.get(f"/datasets/{saved.pk}/"), "customer_id")

    def test_legacy_xls_upload_is_saved_as_dashboard_csv(self):
        user = get_user_model().objects.create_user("xls_owner", password="Example-test-secret-359")
        self.client.force_login(user)
        fixture = Path(__file__).resolve().parent.parent / "tests/fixtures/retail.xls"
        with fixture.open("rb") as handle:
            response = self.client.post("/workspace/", {"name": "Legacy workbook", "money_unit": "dollars",
                                                       "file": SimpleUploadedFile("retail.xls", handle.read())})
        self.assertEqual(response.status_code, 302)
        saved = Dataset.objects.get(owner=user)
        self.assertEqual(saved.order_count, 3)
        self.assertIn('"2025-01-02"', saved.csv)
