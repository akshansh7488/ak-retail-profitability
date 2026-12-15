import csv
import json
import subprocess
from django.contrib.auth import login, get_user_model
from django.contrib.auth.decorators import login_required
from django.contrib.auth.forms import UserCreationForm
from django.conf import settings
from django.db import transaction
from django.http import HttpResponse
from django.shortcuts import get_object_or_404, redirect, render
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_http_methods, require_GET, require_POST
from .models import Dataset


@require_GET
def dashboard(request):
    html = (settings.BASE_DIR / "dist/index.html").read_text()
    html = html.replace("https://ak-retail-workspaces.onrender.com/", "/")
    if request.user.is_authenticated:
        html = html.replace('<a href="/login/">Log in</a><a href="/signup/">Sign up</a>', '<a href="/workspace/">My workspace</a>')
    return HttpResponse(html)


@never_cache
@require_http_methods(["GET", "POST"])
def register(request):
    form = UserCreationForm(request.POST if request.method == "POST" else None)
    if request.method == "POST" and form.is_valid():
        login(request, form.save(), backend="django.contrib.auth.backends.ModelBackend")
        return redirect("workspace")
    return render(request, "form.html", {"form": form, "heading": "Create account"})


@never_cache
@login_required
@require_http_methods(["GET", "POST"])
def workspace(request):
    datasets = Dataset.objects.filter(owner=request.user).defer("csv").order_by("-created")
    error = ""
    if request.method == "POST":
        upload = request.FILES.get("file")
        name = request.POST.get("name", "").strip()
        note = request.POST.get("note", "").strip()
        if not upload or upload.size > 8_000_000 or not 0 < len(name) <= 120 or len(note) > 400:
            error = "Enter a dataset name and choose a CSV or Excel file up to 8 MB."
        else:
            try:
                raw = upload.read()
                if upload.name.lower().endswith((".xlsx", ".xls")):
                    source, profile = validate_excel(raw, request.POST.get("money_unit", "dollars"))
                elif upload.name.lower().endswith(".csv"):
                    source = raw.decode("utf-8-sig")
                    profile = validate_csv(source)
                else:
                    raise ValueError("Choose a .csv, .xls, or .xlsx file.")
                limit = int(request.POST.get("loss_limit", "20"))
                if not 0 <= limit <= 100:
                    raise ValueError("Choose a loss threshold from 0 to 100.")
                with transaction.atomic():
                    get_user_model().objects.select_for_update().get(pk=request.user.pk)
                    if datasets.count() >= 5:
                        raise ValueError("Your workspace holds up to five datasets.")
                    Dataset.objects.create(owner=request.user, name=name, note=note, csv=source, loss_limit=limit, **profile)
                return redirect("workspace")
            except (UnicodeError, ValueError, csv.Error, subprocess.TimeoutExpired) as exc:
                error = str(exc)
    return render(request, "workspace.html", {"datasets": datasets, "error": error})


def validate_csv(source):
    # Use the dashboard parser so uploaded datasets can always reopen in the viewer.
    if "\x00" in source:
        raise ValueError("The CSV contains a null character.")
    result = subprocess.run(["node", "accounts/validate.mjs"], cwd=settings.BASE_DIR,
                            input=source, text=True, capture_output=True, timeout=15)
    if result.returncode:
        raise ValueError(result.stderr.strip() or "Invalid CSV.")
    return json.loads(result.stdout)


def validate_excel(raw, money_unit):
    if money_unit not in ("dollars", "cents"):
        raise ValueError("Choose whether Excel amounts are dollars or cents.")
    result = subprocess.run(["node", "--max-old-space-size=192", "accounts/validate.mjs", "excel", money_unit],
                            cwd=settings.BASE_DIR, input=raw, capture_output=True, timeout=20)
    if result.returncode:
        raise ValueError(result.stderr.decode("utf-8", "replace").strip() or "Invalid Excel workbook.")
    parsed = json.loads(result.stdout)
    source = parsed.pop("csv")
    parsed.pop("sheet", None)
    parsed.pop("line_items", None)
    return source, parsed


@never_cache
@login_required
@require_GET
def content(request, key):
    dataset = get_object_or_404(Dataset, owner=request.user, pk=key)
    return HttpResponse(dataset.csv, content_type="text/plain; charset=utf-8")


@never_cache
@login_required
@require_POST
def remove(request, key):
    get_object_or_404(Dataset, owner=request.user, pk=key).delete()
    return redirect("workspace")
