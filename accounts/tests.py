from django.contrib.auth import get_user_model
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
