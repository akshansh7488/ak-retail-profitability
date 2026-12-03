from django.contrib.auth import views as auth
from django.urls import path
from . import views

urlpatterns = [
    path("", views.dashboard),
    path("signup/", views.register),
    path("login/", auth.LoginView.as_view(template_name="form.html", extra_context={"heading": "Log in"})),
    path("logout/", auth.LogoutView.as_view()),
    path("password/", auth.PasswordChangeView.as_view(template_name="form.html", success_url="/workspace/", extra_context={"heading": "Change password"})),
    path("workspace/", views.workspace, name="workspace"),
    path("datasets/<uuid:key>/", views.content),
    path("datasets/<uuid:key>/remove/", views.remove),
]
