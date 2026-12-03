import uuid
from django.conf import settings
from django.db import models

class Dataset(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    owner = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    name = models.CharField(max_length=120)
    note = models.CharField(max_length=400, blank=True)
    csv = models.TextField()
    created = models.DateTimeField(auto_now_add=True)
    loss_limit = models.PositiveSmallIntegerField(default=20)
    order_count = models.PositiveIntegerField()
    loss_count = models.PositiveIntegerField()

    @property
    def loss_rate(self):
        return 100 * self.loss_count / self.order_count
